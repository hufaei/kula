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
