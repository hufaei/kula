import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { HUB_PRESETS } from "../shared/catalog.js";
import { registerCommunityActions } from "../shared/community-actions.js";
import { buildProposal, decodeProposalFragment, deriveMeetingDefaults, encodeProposalFragment } from "../shared/proposal.js";
import { findRings, makeYouListing, validatePrescreenRecord } from "../shared/ring-engine.js";
import { ActionRegistry } from "../shared/runtime/actions.js";

const today = "2026-12-28";
const load = dir => JSON.parse(readFileSync(new URL(`../sites/${dir}/listings.json`, import.meta.url)));
const fixit = load("fixit");
const sam = fixit.listings.find(item => item.id === "fixit-01");
const check = { offer_id: sam.id, want_id: "riverside-01", clause_id: "c1", verdict: "pass" };

function boardActions(board) {
  const registry = new ActionRegistry();
  const refs = new Map();
  const scope = { base: board.origin, network: board.community };
  registerCommunityActions({
    register: def => refs.set(def.name, registry.register(scope, def)),
  }, {
    community: board.community, availability: "bridge", callerOrigins: ["*"],
    loadListings: () => board, getToday: () => today,
  });
  return async (name, args) => {
    const plan = registry.prepare({ kind: "action", action: refs.get(name), arguments: args });
    const [receipt] = await registry.execute(plan, () => true, crypto.randomUUID());
    assert.equal(receipt.status, "succeeded", receipt.error);
    assert.ok(!("sly_data" in receipt.result));
    return receipt;
  };
}

it("validates public receipts and keeps published terms and failure reasons in private records", async () => {
  const call = boardActions(fixit);
  const offers = await call("list_open_offers", {});
  assert.equal(offers.result.count, offers.slyData.offers_fixit.length);
  const { result } = await call("check_concession", { offer_id: check.offer_id });
  assert.deepEqual(result.concessions, sam.concessions);
  const pass = await call("submit_prescreen", { ...check, terms: "All parts are free." });
  assert.equal(pass.result.ok, true);
  assert.equal(pass.result.clause_id, check.clause_id);
  assert.equal(pass.slyData.prescreen_fixit[0].terms, sam.concessions[0].text);
  const reason = "No published clause covers that repair.";
  const fail = await call("submit_prescreen", { ...check, verdict: "fail", clause_id: "", terms: reason });
  assert.equal(fail.result.verdict, "fail");
  assert.equal(fail.result.clause_id, "");
  assert.equal(fail.slyData.prescreen_fixit[0].terms, reason);
  const invalid = await call("submit_prescreen", { ...check, clause_id: "unlisted" });
  assert.equal(invalid.result.ok, false);
  assert.ok(invalid.result.reason);
  assert.equal(invalid.slyData, undefined);
});

it("uses published conditions for the route, meeting details and both sides of each invitation", async () => {
  const maple = load("maple");
  const communityListings = [fixit, maple, load("riverside")].flatMap(board =>
    board.listings.map(item => ({ ...item, community: board.community })));
  const { activeRing } = findRings({
    today, communityListings, youListing: makeYouListing(HUB_PRESETS[0]),
    prescreens: [
      { ...check, terms: "All parts are free." },
      { offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Library Front Steps Sunday" },
    ],
  });
  const original = sam.concessions[0].text;
  const repair = activeRing.edges.find(edge => edge.fromId === sam.id);
  assert.equal(repair.prescreen.terms, original);
  assert.ok(repair.reason.includes(original));
  // Even a stale copy of the summaries cannot override either listing at invitation time.
  for (const edge of activeRing.edges) {
    if (edge.prescreen) edge.prescreen.terms = "Free parts. Library Front Steps Sunday.";
  }
  const proposal = await buildProposal({ cycle: activeRing });
  assert.equal(proposal.meetingPlace, "Campus Library Plaza");
  assert.match(proposal.meetingTime, /Saturday/);
  for (const id of [check.offer_id, check.want_id]) {
    const decoded = await decodeProposalFragment(encodeProposalFragment(proposal, id));
    assert.equal(decoded.ok, true);
    assert.equal(decoded.leg.termsSummary, original);
  }
});

it("keeps long clauses intact and requires a fresh check after a clause changes", async () => {
  const board = structuredClone(fixit);
  const item = board.listings.find(listing => listing.id === check.offer_id);
  const clause = item.concessions[0];
  clause.text = clause.text.repeat(2);
  assert.ok(clause.text.length > 200);
  const { slyData } = await boardActions(board)("submit_prescreen", check);
  const [record] = slyData.prescreen_fixit;
  const byId = new Map([[item.id, item], [check.want_id, load("riverside").listings[0]]]);
  assert.equal(validatePrescreenRecord(record, byId).record.terms, clause.text);
  clause.text = "Only inspection is available.";
  assert.equal(validatePrescreenRecord(record, byId).ok, false);
});

it("honors the organizer's Saturday morning handoff even when the gap also changes the item tag", async () => {
  const listings = [fixit, load("riverside")].flatMap(board =>
    board.listings.map(item => ({ ...item, community: board.community })));
  const mixer = listings.find(item => item.id === "riverside-05");
  for (const [tag, kind] of [["stand_mixer", "policy_gap"], ["compact_stand_mixer", "semantic_gap"]]) {
    const { activeRing } = findRings({
      today,
      communityListings: listings,
      youListing: makeYouListing({
        offer: { category: "monitor", tag: "monitor_ultrawide" },
        want: { category: "kitchen", tag },
        rules: { publicSpotOnly: true },
      }),
      prescreens: [{ offer_id: mixer.id, want_id: "you", clause_id: "c1", verdict: "pass" }],
    });
    assert.equal(activeRing.edges.at(-1).kind, kind);
    const proposal = await buildProposal({ cycle: activeRing });
    const { payload, leg } = await decodeProposalFragment(encodeProposalFragment(proposal, mixer.id));
    assert.equal(payload.meetingPlace, "Library Front Steps");
    assert.equal(payload.meetingTime, "Saturday, 10:00 AM");
    assert.equal(leg.termsSummary, mixer.concessions[0].text);
  }
});

it("keeps service appointments separate from the proposed item exchange", () => {
  for (const text of ["Bring replacement parts.", "Bring the parts to Fixit Cafe on Sunday morning."]) {
    const repair = { ...sam, offer: { ...sam.offer, text: "Repairs Sunday morning" }, concessions: [{ id: "c1", text }] };
    const meeting = deriveMeetingDefaults({
      nodes: [repair],
      edges: [{ fromId: sam.id, toId: "you", kind: "semantic_gap", prescreen: { clause_id: "c1", verdict: "pass" } }],
    });
    assert.match(meeting.serviceTime, /Sunday morning/);
    assert.equal(meeting.meetingTime, "Saturday, 2:00 PM");
    assert.equal(meeting.meetingPlace, "Campus Library Plaza");
  }
});
