import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyConfirmation,
  applyDecline,
  buildConfirmReturnLink,
  buildProposal,
  decodeProposalFragment,
  encodeProposalFragment,
  parseConfirmReturnCode,
} from "../shared/proposal.js";

const SAMPLE_CYCLE = {
  nodes: [
    { id: "you", community: "hub", member: "You", offer: { tag: "monitor_24", text: "24″ desktop monitor — clean IPS screen with HDMI cable and power cord" }, contact_channel: "Organizer (You)" },
    { id: "fixit-01", community: "fixit", member: "Sam", concessions: [{ id: "c1", text: "Sam will inspect amp; Leo buys parts." }], offer: { category: "repair", tag: "soldering", text: "2 hours electronics soldering at Saturday clinic" }, contact_channel: "Fixit Cafe board @Sam" },
    { id: "riverside-01", community: "riverside", member: "Leo", offer: { tag: "film_camera", text: "Olympus OM-1 35mm film camera with 50mm lens" }, contact_channel: "Riverside group @Leo" },
    { id: "maple-01", community: "maple", member: "Maya", concessions: [{ id: "c1", text: "Meet at Library Plaza Saturday 2pm." }], offer: { tag: "commuter_bike", text: "7-speed commuter bike — tuned last spring" }, contact_channel: "Maple Hall board @Maya" },
  ],
  edges: [
    { fromId: "you", toId: "fixit-01", kind: "exact", status: "exact" },
    { fromId: "fixit-01", toId: "riverside-01", kind: "semantic_gap", status: "prescreened_pass", prescreen: { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass" } },
    { fromId: "riverside-01", toId: "maple-01", kind: "exact", status: "exact" },
    { fromId: "maple-01", toId: "you", kind: "policy_gap", status: "prescreened_pass", prescreen: { offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass" } },
  ],
  communityKeys: ["fixit", "maple", "riverside"],
  isRepaired: true,
};

describe("proposal codec & integrity", () => {
  it("builds deterministic termsHash, UTF-8 safe fragment round-trip, 1/4 confirmed, and zero PII", async () => {
    const p1 = await buildProposal({ cycle: SAMPLE_CYCLE, createdAt: 1700000000000, id: "kula-demo01" });
    const p2 = await buildProposal({ cycle: SAMPLE_CYCLE, createdAt: 1700000000000, id: "kula-demo01" });
    assert.equal(p1.termsHash, p2.termsHash);
    assert.match(p1.termsHash, /^[a-f0-9]{12}$/);
    assert.match(p1.pickupPhrase, /^[a-z]+-[a-z]+-[a-z]+$/);
    assert.equal(p1.members.filter(m => m.status === "confirmed").length, 1);

    const frag = encodeProposalFragment(p1, "maple-01");
    assert.ok(frag.length < 2200, `Fragment too large: ${frag.length}`);
    const decoded = await decodeProposalFragment(`#proposal=${frag}`);
    assert.equal(decoded.ok, true);
    assert.equal(decoded.payload.termsHash, p1.termsHash);
    assert.deepEqual(decoded.payload.legs, p1.canonicalLegs);
    assert.equal(decoded.leg.listingId, "maple-01");
    assert.equal("pickupPhrase" in decoded.payload, false);

    // Zero PII patterns (email, phone, street address) and no contactChannel in fragment
    const serialized = JSON.stringify(decoded.payload);
    assert.doesNotMatch(serialized, /@[\w.-]+\.\w{2,}/);
    assert.doesNotMatch(serialized, /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/);
    assert.equal(serialized.includes("contactChannel"), false);
  });

  it("requires a check for the current recipient and a current published clause before issuing", async () => {
    const cycle = structuredClone(SAMPLE_CYCLE);
    const check = cycle.edges[1].prescreen;
    check.want_id = "tool-01";
    await assert.rejects(buildProposal({ cycle }), /published condition/);
    check.want_id = cycle.edges[1].toId;
    check.clause_text = "Superseded terms";
    await assert.rejects(buildProposal({ cycle }), /published condition/);
    cycle.edges[1].prescreen = { terms: "Unverified text." };
    await assert.rejects(buildProposal({ cycle }), /published condition/);
  });

  it("rejects tampered payloads and malformed fragments", async () => {
    const p = await buildProposal({ cycle: SAMPLE_CYCLE, createdAt: 1700000000000, id: "kula-demo02" });
    const goodFrag = encodeProposalFragment(p, "maple-01");
    const decoded = await decodeProposalFragment(goodFrag);

    const reencode = obj => Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
    const badCases = [
      "",
      "not-valid-base64!!!",
      reencode({ id: p.id }),
      reencode({ ...decoded.payload, meetingPlace: "Back Alley" }),
      reencode({ ...decoded.payload, legs: decoded.payload.legs.map((l, i) => i === 0 ? { ...l, termsSummary: "Changed" } : l) }),
      reencode({ ...decoded.payload, forListingId: "ghost-99" }),
    ];

    for (const bad of badCases) {
      const res = await decodeProposalFragment(`#proposal=${bad}`);
      assert.equal(res.ok, false);
    }
  });

  it("parses URL/hash/raw confirm codes and enforces hash match, member check, idempotency, and decline", async () => {
    const p = await buildProposal({ cycle: SAMPLE_CYCLE, createdAt: 1700000000000, id: "kula-demo03" });
    const { url, code } = buildConfirmReturnLink("https://kula-hub.pages.dev", p.id, "maple-01", p.termsHash);

    for (const input of [url, `#confirm=${code}`, code]) {
      const parsed = parseConfirmReturnCode(input);
      assert.equal(parsed.ok, true);
      assert.equal(parsed.decision, "confirmed");
      assert.equal(parsed.listingId, "maple-01");
      assert.equal(parsed.termsHash, p.termsHash);
    }

    assert.equal(applyConfirmation(p, { proposalId: p.id, listingId: "maple-01", termsHash: "000000000000" }).ok, false);
    assert.equal(applyConfirmation(p, { proposalId: "other", listingId: "maple-01", termsHash: p.termsHash }).ok, false);
    assert.equal(applyConfirmation(p, { proposalId: p.id, listingId: "you", termsHash: p.termsHash }).ok, false);
    assert.equal(applyConfirmation(p, { proposalId: p.id, listingId: "unknown-1", termsHash: p.termsHash }).ok, false);

    const first = applyConfirmation(p, { proposalId: p.id, listingId: "maple-01", termsHash: p.termsHash, now: 1700000005000 });
    assert.equal(first.ok, true);
    assert.equal(first.changed, true);
    assert.equal(first.proposal.members.filter(m => m.status === "confirmed").length, 2);

    const dup = applyConfirmation(first.proposal, { proposalId: p.id, listingId: "maple-01", termsHash: p.termsHash });
    assert.equal(dup.ok, true);
    assert.equal(dup.changed, false);
    assert.equal(dup.proposal.members.filter(m => m.status === "confirmed").length, 2);

    const declined = applyDecline(first.proposal, "riverside-01");
    assert.equal(declined.ok, true);
    assert.equal(declined.proposal.members.find(m => m.listingId === "riverside-01").status, "declined");
  });

  it("keeps repair and handoff terms intact and records a member’s decline once across devices", async () => {
    const cycle = structuredClone(SAMPLE_CYCLE);
    const repair = "Sam can inspect the stereo at the Saturday clinic and solder damaged joints if needed. Leo will supply and pay for all replacement components.";
    cycle.nodes[1].concessions[0].text = repair;
    cycle.nodes[3].concessions[0].text = "Meet at Library Front Steps on Sunday afternoon.";
    const proposal = await buildProposal({ cycle });
    const { payload, leg } = await decodeProposalFragment(encodeProposalFragment(proposal, "fixit-01"));
    assert.equal(leg.termsSummary, repair);
    assert.match(payload.serviceTime, /Saturday/);
    assert.match(payload.meetingTime, /Sunday/);
    assert.equal(payload.meetingPlace, "Library Front Steps");

    const { code, url } = buildConfirmReturnLink("https://kula-hub.pages.dev", payload.id, leg.listingId, payload.termsHash, "declined");
    assert.equal(code, `${proposal.id}.fixit-01.${proposal.termsHash}.decline`);
    const response = parseConfirmReturnCode(code);
    assert.equal(response.decision, "declined");
    const first = applyConfirmation(proposal, response);
    assert.equal(first.changed, true);
    assert.deepEqual(first.proposal.members.map(m => m.status), ["confirmed", "declined", "pending", "pending"]);
    const duplicate = applyConfirmation(first.proposal, parseConfirmReturnCode(url));
    assert.equal(duplicate.changed, false);
    assert.equal(duplicate.proposal, first.proposal);
  });
});
