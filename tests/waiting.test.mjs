import assert from "node:assert/strict";
import { it } from "node:test";
import { TraceBus } from "../shared/runtime/trace.js";
import { COMMUNITY_META } from "../shared/catalog.js";
import { HubState } from "../sites/hub/hub-state.js";
import { TraceFeed } from "../sites/hub/trace-feed.js";
import { routeChange, waitingProgress } from "../sites/hub/waiting.js";

function setup() {
  const state = new HubState({ storage: null });
  const trace = new TraceBus();
  const feed = new TraceFeed(null, state);
  feed.attach(trace);
  const host = key => new URL(COMMUNITY_META[key].origin).host;
  const ask = key => trace.start("remote_call", { peerOrigin: host(key) });
  return { state, trace, feed, ask, host, view: () => waitingProgress(state, feed.turn) };
}

it("counts replies separately from validated listings for the current search", () => {
  const { state, trace, feed, ask, host, view } = setup();
  state.requestedBoards = Object.keys(COMMUNITY_META);
  const run = trace.start("run");
  const maple = ask("maple");
  const fixit = ask("fixit");
  trace.note("consent", { peerOrigin: host("riverside"), decision: "declined" });
  trace.end(maple, { responsePreview: "There are 1,000 offers." });
  assert.equal(view().metric, "1/4 replied");
  assert.equal(view().boards.get("maple").received, true);
  assert.equal(view().boards.get("riverside").received, false);
  assert.equal(view().boards.get("fixit").received, false);
  assert.equal(view().boards.get("riverside").label, "Skipped");
  feed.noteWorkflowReceipt("maple", { count: 15 });
  assert.equal(view().metric, "1/4 replied · 15 listings");
  trace.end(fixit);
  feed.noteWorkflowReceipt("fixit", { count: 15 });
  assert.equal(view().metric, "2/4 replied · 30 listings");
  trace.end(run);
  assert.equal(view(), null);
  state.requestedBoards = ["maple"];
  trace.start("run");
  assert.equal(view().metric, "0/1 replied");
});

it("updates only the condition checked by its own board for the requested pair", () => {
  const { state, trace, feed, ask, view } = setup();
  const a = { fromCommunity: "maple", fromId: "maple-01", toId: "you" };
  const b = { fromCommunity: "fixit", fromId: "fixit-01", toId: "tool-01" };
  state.beginGapChecks([a, b]);
  trace.start("run");
  const maple = ask("maple");
  ask("fixit");
  trace.end(maple, { responsePreview: "All checks passed." });
  assert.equal(view().metric, "0/2 checked");
  feed.noteWorkflowReceipt("maple", { checks: [
    { ...a, status: "pass" },
    { ...b, status: "pass" },
  ] });
  assert.equal(view().checks.get("maple-01->you"), "pass");
  assert.equal(view().checks.get("fixit-01->tool-01"), "checking");
  assert.equal(view().action, "Waiting for Fixit Cafe…");
  assert.equal(view().metric, "1/2 checked");
  assert.equal(state.prescreens.size, 0);
});

it("describes new participants and the handoff that changed after a decline", () => {
  const state = new HubState({ storage: null });
  state.stage = "gaps";
  state.excludedIds.add("maple-01");
  const people = [["you", "You"], ["fixit-01", "Sam"], ["tool-01", "Nadia"], ["riverside-02", "Devon"]];
  const nodes = people.map(([id, member]) => ({ id, member }));
  state.offersByCommunity.set("fixit", [nodes[1]]);
  state.offersByCommunity.set("tool_library", [nodes[2]]);
  state.lastRingResult = { candidateRing: { nodes }, gaps: [{ fromId: "fixit-01", toId: "tool-01" }] };
  const previous = ["you", "fixit-01", "riverside-01", "maple-01"].map(listingId =>
    ({ listingId, status: listingId === "maple-01" ? "declined" : "pending" }));
  assert.equal(routeChange(previous, state), "Nadia and Devon join this route. Sam → Nadia needs a fresh check.");
});
