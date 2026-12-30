import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TraceBus } from "../shared/runtime/trace.js";
import { ActionRegistry } from "../shared/runtime/actions.js";
import { executeToolCalls } from "../shared/runtime/runner.js";
import { COMMUNITY_META, HUB_PRESETS } from "../shared/catalog.js";
import { HubState } from "../sites/hub/hub-state.js";
import { registerActions, createHubActionHandlers } from "../sites/hub/site-actions.js";
import { TraceFeed } from "../sites/hub/trace-feed.js";

const boards = Object.fromEntries(Object.values(COMMUNITY_META).map(({ key, dir }) => [
  `offers_${key}`, JSON.parse(readFileSync(new URL(`../sites/${dir}/listings.json`, import.meta.url))).listings,
]));

// Exercise the published action registry, including truncated previews and
// cancelled calls whose transport status is still "ok". No model or network.
function setup() {
  const trace = new TraceBus();
  const state = new HubState({ storage: null, getToday: () => "2026-12-28" });
  state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
  const turns = [];
  const feed = new TraceFeed(null, state, { onTurnEnd: turn => turns.push(turn) });
  feed.attach(trace);
  const scope = { base: "https://kula-hub.pages.dev/", network: "kula_hub" };
  const actions = new ActionRegistry();
  const handlers = createHubActionHandlers(state);
  const tools = {};
  registerActions({ register(definition) {
    const run = definition.name === "find_rings" ? handlers.findRings : handlers.issueProposal;
    tools[definition.name] = { kind: "website", ref: actions.register(scope, definition, run) };
  } });
  const manifest = { actions: { agentTools: Object.keys(tools) } };
  async function call(name, { args = {}, slyData = {}, confirm = () => true } = {}) {
    const ctx = {
      isTop: true, trace, actions, manifest, slyData: { ...slyData }, confirmWebsiteActions: confirm,
      baseOrigin: scope.base, network: { name: scope.network },
    };
    const tool = { name: `website_${name}`, args, entry: tools[name] };
    const [result] = await executeToolCalls(ctx, [tool], null, []);
    return result.error || JSON.parse(result.content);
  }
  return { trace, state, turns, feed, call };
}

describe("Hub activity and turn outcomes", () => {
  it("does not blame uncontacted boards when the Hub runs out of model credit", () => {
    const { trace, state, feed } = setup();
    state.requestedBoards = Object.keys(COMMUNITY_META);
    const run = trace.start("run");
    const model = trace.start("model_call", { origin: "kula-hub.pages.dev" });
    trace.update(model, { httpStatus: 402, responseText: "private provider response" });
    trace.fail(model, "refused");
    trace.fail(run, "refused");
    assert.equal(state.stage, "idle");
    assert.equal(state.isTurnRunning, false);
    assert.equal(state.boardIssues.size, 0);
    assert.match(state.lastNotice.text, /credit.*402/i);
    assert.equal(state.lastNotice.action, "model-settings");
    assert.match(feed.entries[0].text, /credit/i);
    assert.doesNotMatch(JSON.stringify([state.lastNotice, feed.entries]), /private provider response/);
    trace.end(trace.start("run"));
    assert.equal(state.lastNotice, null);
  });

  it("keeps credit failures separate from a declined request, offline board and valid reply", async () => {
    const { trace, state, feed, call } = setup();
    state.requestedBoards = Object.keys(COMMUNITY_META);
    const run = trace.start("run");
    const host = key => new URL(COMMUNITY_META[key].origin).host;
    trace.note("consent", { peerOrigin: host("maple"), decision: "declined" });
    trace.fail(trace.start("remote_fetch", { peerOrigin: host("riverside") }), "HTTP 402 from a website");
    const peer = trace.start("remote_call", { peerOrigin: host("fixit") });
    trace.end(trace.start("model_call", { origin: host("fixit") }), { status: "error", httpStatus: 402 });
    trace.fail(peer, "model stopped");
    await call("find_rings", { slyData: { offers_tool_library: boards.offers_tool_library } });
    // The Hub can finish local matching even if a community's model call failed.
    trace.end(run);
    assert.equal(state.boardIssues.get("maple"), "consent");
    assert.equal(state.boardIssues.get("fixit"), "billing");
    assert.equal(state.boardIssues.get("riverside"), "connection");
    assert.ok(state.receivedBoards.has("tool_library"));
    assert.equal(state.boardIssues.size, 3);
    assert.equal(state.lastNotice.action, "model-settings");
    assert.doesNotMatch(JSON.stringify(feed.entries), /Fixit Cafe request failed/);
  });

  it("distinguishes an invalid decision from transport failure or a refusal", async () => {
    const { trace, state, call, feed } = setup();
    await call("find_rings", { slyData: boards });
    const gap = state.lastRingResult.gaps.find(g => g.fromCommunity === "fixit");
    state.beginGapChecks([gap]);
    const run = trace.start("run");
    const origin = new URL(COMMUNITY_META.fixit.origin).host;
    const remote = trace.start("remote_call", { peerOrigin: origin });
    trace.note("kula_check_correction", { origin });
    trace.note("kula_check_issue", { origin, code: "invalid_decision" });
    trace.fail(remote, "private data");
    trace.end(run);
    assert.deepEqual(state.retryGaps, [gap]);
    assert.match(feed.entries[0].text, /invalid answer twice/);
    assert.doesNotMatch(JSON.stringify(feed.entries), /private data/);
  });

  it("keeps an unpaid check retryable alongside a verified check", async () => {
    const { trace, state, call } = setup();
    await call("find_rings", { slyData: boards });
    state.beginGapChecks(state.lastRingResult.gaps);
    const run = trace.start("run");
    const origin = new URL(COMMUNITY_META.fixit.origin).host;
    trace.end(trace.start("model_call", { origin }), { status: "error", httpStatus: 402 });
    await call("find_rings", { slyData: {
      prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass" }],
    } });
    trace.end(run);
    assert.deepEqual(state.retryGaps.map(g => g.fromCommunity), ["fixit"]);
    assert.equal(state.stage, "failed_prescreen");
    assert.equal([...state.failedGapAttempts.values()][0].kind, "billing");
    assert.match(state.lastNotice.text, /credit/i);
  });

  it("distinguishes a malformed call, a corrected search and a rejected search with a stale result", async () => {
    const { trace, state, turns, feed, call } = setup();
    const run = trace.start("run");
    assert.match((await call("find_rings", { args: { "{}": "" } })).message, /Unexpected/);
    assert.match(feed.entries[0].text, /Could not check/);
    await call("find_rings", { slyData: boards });
    assert.match(feed.entries[0].text, /Checked for swap rings/);
    trace.end(run);
    assert.equal(turns[0].turnId, run);
    assert.equal(turns[0].matchSucceeded, true);

    const rejected = trace.start("run");
    const previous = state.lastRingResult;
    const response = await call("find_rings", { args: { want_tag: "espresso_machine" } });
    assert.equal(response.result.ok, false);
    assert.equal(state.lastRingResult, previous);
    trace.end(rejected);
    assert.equal(turns[1].matchSucceeded, false);
    assert.match(feed.entries[0].text, /Could not check/);
  });

  it("reports a validated check separately from a reply for the wrong requester", async () => {
    const { trace, state, feed, turns, call } = setup();
    await call("find_rings", { slyData: boards });
    state.beginGapChecks(state.lastRingResult.gaps);
    const run = trace.start("run");
    const peerOrigin = new URL(COMMUNITY_META.fixit.origin).host;
    const request = trace.start("remote_call", { peerOrigin });
    trace.end(request, { responsePreview: "Both checks passed!" });
    trace.note("sly_data_accepted", { peerOrigin, keys: ["prescreen_fixit"] });
    assert.match(feed.entries[0].text, /Received check data/);
    const receipt = await call("find_rings", { slyData: {
      prescreen_fixit: [{ offer_id: "fixit-01", want_id: "tool-01", clause_id: "c1", verdict: "pass", terms: "Wrong target." }],
      prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Public meetup." }],
    } });
    // This is the evidence the model receives before the UI closes the turn.
    assert.equal(receipt.status, "succeeded");
    assert.equal(receipt.result.status, "incomplete");
    assert.deepEqual(receipt.result.checks, [
      { offer_id: "fixit-01", want_id: "riverside-01", status: "missing" },
      { offer_id: "maple-01", want_id: "you", status: "pass" },
    ]);
    trace.end(run);
    const text = feed.entries.map(e => e.text).join("\n");
    assert.match(text, /Fixit Cafe check still open/);
    assert.match(text, /Maple Hall pre-screen passed/);
    assert.doesNotMatch(text, /Both checks passed|Fixit Cafe pre-screen passed/);
    assert.equal(turns[0].hasBoardRequest, true);
    assert.equal(turns[0].requestedChecks.length, 2);
    assert.equal(state.stage, "failed_prescreen");
  });

  it("does not use a match computed before the last board response", async () => {
    const { trace, turns, call } = setup();
    const run = trace.start("run");
    await call("find_rings");
    trace.note("sly_data_accepted", { peerOrigin: new URL(COMMUNITY_META.fixit.origin).host, keys: ["offers_fixit"] });
    trace.end(run);
    assert.equal(turns[0].matchAttempted, true);
    assert.equal(turns[0].matchSucceeded, false);
  });

  it("distinguishes a new proposal from a cancellation, sync, or duplicate", async () => {
    const { trace, state, feed, turns, call } = setup();
    state.setYouConfig({ ...HUB_PRESETS[1], presetId: HUB_PRESETS[1].id });
    await call("find_rings", { slyData: boards });
    const run = trace.start("run");
    await call("issue_proposal");
    trace.end(run);
    assert.equal(turns[0].proposalCreated, true);
    assert.match(feed.entries[0].text, /proposal ready/);
    const existing = state.activeProposal;
    const duplicate = trace.start("run");
    await call("issue_proposal");
    trace.end(duplicate);
    assert.equal(turns[1].proposalCreated, false);
    state.activeProposal = null;
    const cancelled = trace.start("run");
    await call("issue_proposal", { confirm() { state.activeProposal = existing; return false; } });
    trace.end(cancelled);
    assert.equal(turns[2].proposalAttempted, true);
    assert.equal(turns[2].proposalCreated, false);
    assert.match(feed.entries[0].text, /No new proposal/);
  });

  it("preserves consent and failed-board outcomes after the state clears outstanding requests", () => {
    const { trace, state, turns, feed } = setup();
    state.requestedBoards = ["maple", "fixit"];
    const run = trace.start("run");
    trace.note("consent", { peerOrigin: new URL(COMMUNITY_META.maple.origin).host, decision: "declined" });
    trace.fail(trace.start("remote_fetch", { peerOrigin: new URL(COMMUNITY_META.fixit.origin).host }), "offline");
    trace.end(run);
    assert.equal(state.boardIssues.get("maple"), "consent");
    assert.equal(state.boardIssues.get("fixit"), "connection");
    assert.deepEqual(turns[0].requestedBoards, ["maple", "fixit"]);
    assert.match(feed.entries[0].text, /not updated/);
    trace.fail(trace.start("run"), "offline");
    assert.equal(turns[1].turnError, true);
    assert.equal(turns[1].hasBoardRequest, false);
    assert.match(feed.entries[0].text, /error/);
  });
});
