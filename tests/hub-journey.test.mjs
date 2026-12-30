import { HUB_PRESETS } from "../shared/catalog.js";
import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Engine } from "../shared/runtime/engine.js";
import { AgentNetwork } from "../shared/runtime/kernel.js";
import { COMMUNITY_META } from "../shared/catalog.js";
import { HubState } from "../sites/hub/hub-state.js";
import { TraceFeed } from "../sites/hub/trace-feed.js";
import { registerActions, createHubActionHandlers } from "../sites/hub/site-actions.js";
import { bindVerifiedReplies, runButtonTurn } from "../sites/hub/verified-replies.js";

const read = file => JSON.parse(readFileSync(new URL("../sites/" + file, import.meta.url)));
const boards = Object.values(COMMUNITY_META);
const load = key => ({ request: "List open offers.", key });
const match = { name: "website_find_rings", args: {} };

// Run the published Hub network and runtime. Only the model and board transport
// are scripted so ordering and missing receipts can be exercised deterministically.
function setup() {
  const state = new HubState({ storage: null, getToday: () => "2026-12-28" });
  state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
  const engine = new Engine({ originUrl: "https://kula-hub.pages.dev" });
  const feed = new TraceFeed(null, state);
  feed.attach(engine.trace);
  bindVerifiedReplies(engine, state, feed);
  const base = engine.originUrl + "/";
  const network = new AgentNetwork(read("hub/kula_hub.network.json"), "kula_hub");
  const manifest = read("hub/agent-manifest.json");
  const replies = [];
  const llm = {
    baseUrl: "https://example.invalid",
    mock: true,
    async chat() {
      const next = replies.shift();
      if (typeof next === "string") return { content: next, toolCalls: [] };
      return { toolCalls: next.map(({ key, request, name, args }, i) => ({
        id: String(i), type: "function",
        function: { name: name || COMMUNITY_META[key].networkName, arguments: JSON.stringify(args || { request }) },
      })) };
    },
  };
  engine.top = { network, base, manifest, llm };
  const h = createHubActionHandlers(state);
  registerActions({ register(def) {
    engine.actions.register({ base, network: network.name }, def, def.name === "find_rings" ? h.findRings : h.issueProposal);
  } });
  const responses = {};
  const contacts = [];
  engine.resolveRemote = async ref => {
    const board = boards.find(b => b.networkUrl === ref);
    contacts.push(board.key);
    return { invoke: async () => ({
      result: { text: "All checks passed!" },
      slyData: responses[board.key] || { [`offers_${board.key}`]: read(board.dir + "/listings.json").listings },
    }) };
  };
  async function turn(...steps) {
    replies.push(...steps);
    const { text } = await engine.runTurn("Help with my current swap.");
    assert.equal(engine.history.at(-1).content, text);
    return text;
  }
  return { engine, state, responses, contacts, turn };
}

it("includes a fourth board arriving after the match, without another remote call", async () => {
  const { state, engine, turn, contacts } = setup();
  state.requestedBoards = boards.map(b => b.key);
  const text = await turn([load("maple"), load("fixit"), load("riverside")], [match], [load("tool_library")], "45 listings");
  assert.equal(state.lastRingResult.stats.nodeCount, 60);
  assert.equal(state.boardIssues.size, 0);
  assert.equal(contacts.length, 4);
  assert.match(text, /60 listings/);
  assert.deepEqual(engine.slyData, {});
  assert.doesNotMatch(JSON.stringify(engine.history), /contact_channel|offers_maple/);

  engine.onConsent = async () => "decline";
  const refresh = await turn([load("maple")], [match], "Refreshed.");
  assert.match(refresh, /No update from Maple Hall.*Earlier listings/);
  assert.equal(state.boardIssues.get("maple"), "consent");
  assert.equal(contacts.length, 4);
  assert.equal(await turn("Ordinary chat"), "Ordinary chat");
});

it("keeps a stale repair check out of the alternate proposal and retries only that board", async () => {
  const { state, turn, responses, contacts } = setup();
  await turn(boards.map(b => load(b.key)), [match], "loaded");
  state.excludeMember("maple-01");
  const checks = () => [...state.pendingGapChecks.values()].map(g => ({ key: g.fromCommunity, request: g.prescreenPrompt }));
  const pass = (offer_id, want_id) => [{ offer_id, want_id, clause_id: "c1", verdict: "pass" }];
  state.beginGapChecks(state.lastRingResult.gaps);
  responses.fixit = { prescreen_fixit: pass("fixit-01", "riverside-01") };
  responses.riverside = { prescreen_riverside: pass("riverside-02", "you") };
  const text = await turn(checks(), [match], "Both checks passed. Everyone agreed!");
  assert.match(text, /Fixit Cafe.*still open/);
  assert.doesNotMatch(text, /Everyone agreed/);
  assert.equal(state.stage, "failed_prescreen");
  assert.equal((await state.createProposalFromActiveRing()).ok, false);

  state.beginGapChecks(state.retryGaps);
  assert.deepEqual(checks().map(c => c.key), ["fixit"]);
  responses.fixit = { prescreen_fixit: pass("fixit-01", "tool-01") };
  const result = await turn(checks(), [match], "confirmed");
  assert.match(result, /Members still need to confirm/);
  assert.equal(contacts.length, 7);
  assert.equal(state.stage, "ring");
  assert.equal((await state.createProposalFromActiveRing()).ok, true);
});

it("only issues the reviewed route, with no model call for the proposal button", async () => {
  const { engine, state } = setup();
  const h = createHubActionHandlers(state);
  const offers = Object.fromEntries(boards.map(b => [
    "offers_" + b.key, read(b.dir + "/listings.json").listings,
  ]));
  h.findRings({}, { slyData: offers });
  state.beginGapChecks(state.lastRingResult.gaps);
  h.findRings({}, { slyData: {
    prescreen_maple: { offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass" },
    prescreen_fixit: { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass" },
  } });
  assert.equal(state.stage, "ring");
  let models = 0;
  engine.top.llm.chat = async () => { models++; return { content: "OK", toolCalls: [] }; };
  const text = "Create a proposal for the current swap.";
  const create = () => runButtonTurn(engine, text, { kind: "proposal", ring: state.lastRingResult.activeRing });
  engine.onActionConfirm = async () => false;
  await create();
  assert.equal(state.activeProposal, null);
  engine.onActionConfirm = async () => { state.computeRings(); return true; };
  await create();
  assert.equal(state.activeProposal, null);
  assert.equal(engine.slyData.proposal_id, undefined);
  const action = [...engine.actions.entries.values()].find(a => a.name === "issue_proposal");
  const issue = action.execute;
  const shown = [];
  state.subscribe(s => { if (s.activeProposal) shown.push(s.activeProposal.id); });
  engine.onActionConfirm = async () => true;
  for (const failure of ["wrong ID", "lost reply"]) {
    action.execute = async (...args) => {
      const receipt = await issue(...args);
      if (failure === "lost reply") throw new Error("lost reply");
      return { ...receipt, proposalId: "another-proposal" };
    };
    await create();
    assert.equal(state.activeProposal, null);
    assert.equal(engine.slyData.proposal_id, undefined);
    assert.deepEqual(shown, []);
  }
  action.execute = issue;
  let approvals = 0;
  engine.onActionConfirm = async ([item]) => {
    approvals++;
    assert.equal(item.action, "issue_proposal");
    assert.equal(item.effect, "irreversible");
    return true;
  };
  const result = await create();
  assert.equal(approvals, 1);
  assert.equal(models, 0);
  assert.equal(result.slyData.proposal_id, state.activeProposal.id);
  assert.equal(state.stage, "proposed");
  await engine.runTurn(text);
  assert.equal(models, 1, "ordinary chat cannot create a button action by matching its text");
  assert.equal(approvals, 1);
});
