import { it } from "node:test";
import assert from "node:assert/strict";
import { createTour } from "../sites/hub/tour.js";
import { bindReplyReview } from "../sites/hub/review-reply.js";
import { demoTicket } from "../sites/hub/demo-ticket.js";

function memory() {
  const data = new Map([["kula:activeProposalId", "live"]]);
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  };
}

const ids = proposal => proposal.members.map(m => m.listingId);
const checks = state => state.lastRingResult.gaps.map(g => [g.fromId, g.toId]);
const code = (p, id) => [p.id, id, p.termsHash].join(".");

it("recomputes both routes and restores replies across roles without touching the live proposal", async () => {
  const storage = memory();
  const { state, replayChecks, restart } = createTour(storage);
  assert.equal([...state.offersByCommunity.values()].flat().length, 60);
  assert.deepEqual(checks(state), [["fixit-01", "riverside-01"], ["maple-01", "you"]]);
  replayChecks();
  const { proposal: first } = await state.createProposalFromActiveRing();
  assert.deepEqual(ids(first), ["you", "fixit-01", "riverside-01", "maple-01"]);

  const role = createTour(storage).state;
  const decline = code(first, "maple-01") + ".decline";
  assert.equal(role.previewReturnCode(decline).member.status, "declined");
  assert.equal(role.activeProposal.members.at(-1).status, "pending");
  assert.equal(role.handleReturnCode(decline).ok, true);
  state.syncFromStorage();
  assert.equal(state.activeProposal.members.at(-1).status, "declined");
  state.excludeMember("maple-01");
  assert.deepEqual(checks(state), [["fixit-01", "tool-01"], ["riverside-02", "you"]]);
  replayChecks();
  const { proposal: next } = await state.createProposalFromActiveRing();
  assert.deepEqual(ids(next), ["you", "fixit-01", "tool-01", "riverside-02"]);
  assert.equal(state.handleReturnCode(code(first, "fixit-01")).ok, false);

  const returnTabs = ids(next).slice(1).map(id => [createTour(storage).state, id]);
  for (const [tab, id] of returnTabs) {
    assert.equal(tab.handleReturnCode(code(next, id)).ok, true);
  }
  state.syncFromStorage();
  assert.equal(state.stage, "complete");
  restart();
  assert.equal(state.stage, "gaps");
  assert.equal(state.activeProposal, null);
  assert.equal(storage.getItem("kula:activeProposalId"), "live");
});

it("can restart after a refusal leaves no route, even without shared storage", async () => {
  const { state, replayChecks, restart } = createTour(null);
  replayChecks();
  const { proposal } = await state.createProposalFromActiveRing();
  assert.equal(state.handleReturnCode(code(proposal, "fixit-01") + ".decline").ok, true);
  state.excludeMember("fixit-01");
  assert.equal(state.stage, "none");
  restart();
  assert.equal(state.stage, "gaps");
});

async function browser(t) {
  const storage = memory();
  const win = new EventTarget();
  const url = new URL("https://kula-hub.pages.dev/");
  const history = { replaceState: (_, title, next) => { url.href = next; } };
  for (const [key, value] of Object.entries({ window: win, location: url, history, localStorage: storage })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    });
  }
  const { state, replayChecks } = createTour(storage);
  replayChecks();
  const { proposal } = await state.createProposalFromActiveRing();
  const reply = code(proposal, "maple-01");
  return { storage, win, url, state, proposal, reply };
}

it("requires organizer review for an ordinary link, even if marked demo, and allows cancel and paste", async t => {
  const { state, url, reply } = await browser(t);
  const decisions = [false, true];
  url.search = "?demo=1";
  url.hash = "confirm=" + reply;
  const paste = bindReplyReview(state, async content => {
    assert.equal(content.title, "Maya confirmed");
    return decisions.shift();
  }, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(url.hash, "");
  assert.equal(state.activeProposal.members.at(-1).status, "pending");
  let recorded = false;
  assert.equal(paste(reply, () => { recorded = true; }), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.activeProposal.members.at(-1).status, "confirmed");
  assert.equal(recorded, true);
  assert.deepEqual(decisions, []);
});

it("keeps the recovery code visible when a role tab cannot save its reply", async t => {
  const { url, state, storage, reply, proposal } = await browser(t);
  const ticket = demoTicket(proposal.id, "maple-01");
  url.search = "?tour=1&demo=1";
  url.hash = "confirm=" + reply + "&ticket=" + ticket;
  storage.setItem = () => { throw new Error("quota"); };
  bindReplyReview(state, assert.fail, true, assert.fail);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.lastNotice.code, reply);
  assert.equal(state.activeProposal.members.at(-1).status, "pending");
  assert.equal(url.search, "?tour=1");
});
