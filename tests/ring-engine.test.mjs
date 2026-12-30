import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { HANDOFF_MODES } from "../shared/catalog.js";
import { findRings, makeYouListing } from "../shared/ring-engine.js";

const YOU = makeYouListing({
  offer: { category: "monitor", tag: "monitor_24", text: "24-inch monitor" },
  want: { category: "bike", tag: "commuter_bike", text: "Commuter bike" },
  rules: { publicSpotOnly: true },
});

function makeListing(id, community, member, offer, want, extra = {}) {
  return {
    id,
    community,
    member,
    offer,
    want,
    concessions: extra.concessions || [],
    handoff: extra.handoff || HANDOFF_MODES.PUBLIC_SPOT,
    contact_channel: `${community} @${member}`,
    expiresAt: extra.expiresAt || "2027-12-31",
  };
}

describe("ring-engine behavioral invariants", () => {
  it("handles empty listings, exact 2/4-cycles through you, disconnected cycles, and expired items", () => {
    const empty = findRings({ youListing: YOU, communityListings: [], today: "2026-12-28" });
    assert.equal(empty.status, "empty");
    assert.equal(empty.rings.length, 0);

    const listings = [
      // Exact 2-cycle with you
      makeListing("m1", "maple", "Maya", { category: "bike", tag: "commuter_bike", text: "bike" }, { category: "monitor", tag: "monitor_24", text: "monitor" }),
      // Disconnected cycle (should be ignored)
      makeListing("d1", "riverside", "A", { category: "books", tag: "cookbooks", text: "c" }, { category: "tools", tag: "socket_set", text: "s" }),
      makeListing("d2", "fixit", "B", { category: "tools", tag: "socket_set", text: "s" }, { category: "books", tag: "cookbooks", text: "c" }),
      // Expired listing (should be ignored)
      makeListing("exp1", "maple", "Old", { category: "bike", tag: "commuter_bike", text: "old" }, { category: "monitor", tag: "monitor_24", text: "mon" }, { expiresAt: "2025-01-01" }),
    ];

    const res = findRings({ youListing: YOU, communityListings: listings, today: "2026-12-28" });
    assert.equal(res.status, "ring");
    assert.equal(res.rings.length, 1);
    assert.deepEqual(res.activeRing.nodes.map(n => n.id), ["you", "m1"]);
    assert.equal(res.activeRing.isRepaired, false);
  });

  it("blocks T=0 on semantic and policy gaps (not community-to-community handoff), validates prescreens, and handles fail verdict", () => {
    const listings = [
      makeListing("fixit-01", "fixit", "Sam",
        { category: "repair", tag: "soldering", text: "Soldering bench for amps" },
        { category: "monitor", tag: "monitor_24", text: "Monitor" },
        { concessions: [{ id: "c1", text: "Will solder if requester brings parts." }] }
      ),
      makeListing("riverside-01", "riverside", "Leo",
        { category: "camera", tag: "film_camera", text: "Olympus OM-1" },
        { category: "repair", tag: "stereo_amp_repair", text: "Grandpa's old stereo amp has a loud hum and needs someone handy." }
      ),
      makeListing("maple-01", "maple", "Maya",
        { category: "bike", tag: "commuter_bike", text: "7-speed bike" },
        { category: "camera", tag: "film_camera", text: "Film camera" },
        { handoff: HANDOFF_MODES.DOORSTEP, concessions: [{ id: "c1", text: "Can meet at Library Plaza Saturday." }] }
      ),
    ];

    // T=0: 0 rings, exactly 2 gaps (riverside-01 -> maple-01 must NOT be a policy_gap)
    const t0 = findRings({ youListing: YOU, communityListings: listings, today: "2026-12-28" });
    assert.equal(t0.status, "gaps");
    assert.equal(t0.rings.length, 0);
    assert.equal(t0.gaps.length, 2);
    assert.deepEqual(t0.gaps.map(g => `${g.fromId}->${g.toId}:${g.kind}`), [
      "fixit-01->riverside-01:semantic_gap",
      "maple-01->you:policy_gap",
    ]);
    for (const g of t0.gaps) {
      assert.ok(g.prescreenPrompt.length > 0 && g.prescreenPrompt.length <= 140);
    }

    // Invalid prescreens (wrong clause_id or unknown want_id) are ignored
    const spoofed = findRings({
      youListing: YOU,
      communityListings: listings,
      prescreens: [
        { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "fake", verdict: "pass", terms: "ok" },
        { offer_id: "maple-01", want_id: "ghost", clause_id: "c1", verdict: "pass", terms: "ok" },
      ],
      today: "2026-12-28",
    });
    assert.equal(spoofed.status, "gaps");

    // Failed prescreen (even with null clause_id) lands in failedGaps and blocks cycle
    const failed = findRings({
      youListing: YOU,
      communityListings: listings,
      prescreens: [
        { offer_id: "maple-01", want_id: "you", clause_id: null, verdict: "fail", terms: "Cannot travel this weekend." },
      ],
      today: "2026-12-28",
    });
    assert.equal(failed.status, "none");
    assert.equal(failed.failedGaps.length, 1);
    assert.equal(failed.failedGaps[0].fromId, "maple-01");

    // Valid pass prescreens close the 4-node ring
    const repaired = findRings({
      youListing: YOU,
      communityListings: listings,
      prescreens: [
        { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam can inspect; Leo buys parts." },
        { offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Library Plaza Saturday 2pm." },
      ],
      today: "2026-12-28",
    });
    assert.equal(repaired.status, "ring");
    assert.equal(repaired.activeRing.isRepaired, true);
    assert.deepEqual(repaired.activeRing.communityKeys, ["fixit", "maple", "riverside"]);
  });

  it("ranks main ring ahead of backup ring deterministically regardless of input order, and switches on exclusion", () => {
    const listings = [
      makeListing("tool-01", "tool_library", "Nadia",
        { category: "tools", tag: "woodworking_router", text: "Router" },
        { category: "repair", tag: "cordless_drill_repair", text: "Drill fix" }
      ),
      makeListing("riverside-02", "riverside", "Devon",
        { category: "bike", tag: "commuter_bike", text: "Bike" },
        { category: "tools", tag: "woodworking_router", text: "Router" },
        { handoff: HANDOFF_MODES.DOORSTEP, concessions: [{ id: "c1", text: "Sunday library steps." }] }
      ),
      makeListing("maple-01", "maple", "Maya",
        { category: "bike", tag: "commuter_bike", text: "Bike" },
        { category: "camera", tag: "film_camera", text: "Camera" },
        { handoff: HANDOFF_MODES.DOORSTEP, concessions: [{ id: "c1", text: "Saturday plaza." }] }
      ),
      makeListing("riverside-01", "riverside", "Leo",
        { category: "camera", tag: "film_camera", text: "Camera" },
        { category: "repair", tag: "stereo_amp_repair", text: "Amp fix" }
      ),
      makeListing("fixit-01", "fixit", "Sam",
        { category: "repair", tag: "soldering", text: "Soldering" },
        { category: "monitor", tag: "monitor_24", text: "Monitor" },
        { concessions: [{ id: "c1", text: "Parts by requester." }] }
      ),
    ];

    const a = findRings({ youListing: YOU, communityListings: listings, today: "2026-12-28" });
    const b = findRings({ youListing: YOU, communityListings: [...listings].reverse(), today: "2026-12-28" });
    assert.deepEqual(a.gaps, b.gaps);
    assert.deepEqual(a.gaps.map(g => `${g.fromId}->${g.toId}`), ["fixit-01->riverside-01", "maple-01->you"]);

    const afterExclude = findRings({
      youListing: YOU,
      communityListings: listings,
      excludedIds: ["maple-01"],
      today: "2026-12-28",
    });
    assert.equal(afterExclude.status, "gaps");
    assert.deepEqual(afterExclude.gaps.map(g => `${g.fromId}->${g.toId}`), ["fixit-01->tool-01", "riverside-02->you"]);
  });

  it("handles a 50-node synthetic graph under 50ms with valid unique cycles only", () => {
    const cats = ["monitor", "bike", "camera", "tools", "audio", "kitchen"];
    const listings = [];
    for (let i = 0; i < 50; i++) {
      const offerCat = cats[i % cats.length];
      const wantCat = cats[(i + 1) % cats.length];
      listings.push(makeListing(
        `n-${String(i).padStart(2, "0")}`,
        ["maple", "riverside", "fixit", "tool_library"][i % 4],
        `Member${i}`,
        { category: offerCat, tag: `${offerCat}_${i % 2}`, text: `Offer ${i}` },
        { category: wantCat, tag: `${wantCat}_${i % 2}`, text: `Want ${i}` }
      ));
    }
    const start = performance.now();
    const res = findRings({
      youListing: makeYouListing({
        offer: { category: "monitor", tag: "monitor_0", text: "M" },
        want: { category: "tools", tag: "tools_0", text: "T" },
        rules: { publicSpotOnly: false },
      }),
      communityListings: listings,
      today: "2026-12-28",
    });
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 50, `Expected < 50ms, took ${elapsed.toFixed(1)}ms`);
    const seen = new Set();
    for (const r of res.rings) {
      assert.equal(r.nodes[0].id, "you");
      assert.ok(r.nodes.length >= 2 && r.nodes.length <= 4);
      const key = r.nodes.map(n => n.id).join(",");
      assert.ok(!seen.has(key), `Duplicate cycle ${key}`);
      seen.add(key);
    }
  });
});
