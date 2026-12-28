import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HUB_PRESETS, isValidCategoryTag } from "../shared/catalog.js";
import { findRings, makeYouListing } from "../shared/ring-engine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BOARD_DIRS = ["maple", "riverside", "fixit", "tool-library"];

function loadAllBoards() {
  const boards = [];
  const allListings = [];
  for (const dir of BOARD_DIRS) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "sites", dir, "listings.json"), "utf8"));
    boards.push(raw);
    for (const l of raw.listings) {
      allListings.push({ ...l, community: raw.community, communityOrigin: raw.origin });
    }
  }
  return { boards, allListings };
}

describe("60-listing university-town dataset invariants", () => {
  it("has 4x15=60 valid listings, expiresAt 2027-12-31, zero PII, no hidden grants, and combined slyData < 44 KB", () => {
    const { boards, allListings } = loadAllBoards();
    assert.equal(boards.length, 4);
    for (const b of boards) {
      assert.equal(b.listings.length, 15, `${b.community} must have 15 listings`);
    }
    assert.equal(allListings.length, 60);

    const ids = new Set();
    for (const l of allListings) {
      assert.ok(!ids.has(l.id), `Duplicate id ${l.id}`);
      ids.add(l.id);
      assert.equal(l.expiresAt, "2027-12-31");
      assert.ok(isValidCategoryTag(l.offer.category, l.offer.tag), `Unknown offer ${l.offer.category}/${l.offer.tag}`);
      assert.ok(isValidCategoryTag(l.want.category, l.want.tag), `Unknown want ${l.want.category}/${l.want.tag}`);
      for (const c of l.concessions || []) {
        assert.deepEqual(Object.keys(c).sort(), ["id", "text"], `Concession on ${l.id} must have only id & text`);
      }
      const raw = JSON.stringify(l);
      assert.doesNotMatch(raw, /@[\w.-]+\.\w{2,}/, `Email-like string in ${l.id}`);
      assert.doesNotMatch(raw, /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/, `Phone-like string in ${l.id}`);
    }

    // Must stay comfortably below runtime/actions.js 65,536-byte cloneData limit
    const combinedSly = {
      offers_maple: allListings.filter(l => l.community === "maple"),
      offers_riverside: allListings.filter(l => l.community === "riverside"),
      offers_fixit: allListings.filter(l => l.community === "fixit"),
      offers_tool_library: allListings.filter(l => l.community === "tool_library"),
      prescreen_fixit: [{ offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam will inspect Saturday; Leo supplies parts." }],
      prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Campus Library Plaza Saturday." }],
    };
    const bytes = Buffer.byteLength(JSON.stringify(combinedSly), "utf8");
    assert.ok(bytes < 44000, `Combined sly_data too large (${bytes} bytes >= 44000)`);
  });

  it("satisfies Preset 0 main-ring constraints (T=0 0 rings, 2 main gaps, repaired 1 ring len 4 across 3 communities)", () => {
    const { allListings } = loadAllBoards();
    const you = makeYouListing(HUB_PRESETS[0]);

    const t0 = findRings({ youListing: you, communityListings: allListings, today: "2026-12-28" });
    assert.equal(t0.status, "gaps");
    assert.equal(t0.rings.length, 0);
    assert.equal(t0.gaps.length, 2);
    assert.deepEqual(t0.gaps.map(g => `${g.fromId}->${g.toId}:${g.kind}`), [
      "fixit-01->riverside-01:semantic_gap",
      "maple-01->you:policy_gap",
    ]);

    const repaired = findRings({
      youListing: you,
      communityListings: allListings,
      prescreens: [
        { offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam checks amp Saturday; Leo buys parts." },
        { offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Campus Library Plaza Saturday swap day." },
      ],
      today: "2026-12-28",
    });
    assert.equal(repaired.status, "ring");
    assert.equal(repaired.rings.length, 1);
    assert.deepEqual(repaired.activeRing.nodes.map(n => n.id), ["you", "fixit-01", "riverside-01", "maple-01"]);
    assert.equal(repaired.activeRing.communityKeys.length, 3);
  });

  it("satisfies Maya exclusion -> tool-library backup ring, plus Presets 1 and 2", () => {
    const { allListings } = loadAllBoards();
    const you0 = makeYouListing(HUB_PRESETS[0]);

    const altGaps = findRings({
      youListing: you0,
      communityListings: allListings,
      excludedIds: ["maple-01"],
      today: "2026-12-28",
    });
    assert.equal(altGaps.status, "gaps");
    assert.equal(altGaps.rings.length, 0);
    assert.deepEqual(altGaps.gaps.map(g => `${g.fromId}->${g.toId}:${g.kind}`), [
      "fixit-01->tool-01:semantic_gap",
      "riverside-02->you:policy_gap",
    ]);

    const altRing = findRings({
      youListing: you0,
      communityListings: allListings,
      excludedIds: ["maple-01"],
      prescreens: [
        { offer_id: "fixit-01", want_id: "tool-01", clause_id: "c1", verdict: "pass", terms: "Sam checks drill switch; library buys part." },
        { offer_id: "riverside-02", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Library Front Steps Sunday afternoon." },
      ],
      today: "2026-12-28",
    });
    assert.equal(altRing.status, "ring");
    assert.equal(altRing.rings.length, 1);
    assert.ok(altRing.activeRing.communityKeys.includes("tool_library"));
    assert.deepEqual(altRing.activeRing.nodes.map(n => n.id), ["you", "fixit-01", "tool-01", "riverside-02"]);

    // Preset 1: immediate exact 3-node ring
    const p1 = findRings({ youListing: makeYouListing(HUB_PRESETS[1]), communityListings: allListings, today: "2026-12-28" });
    assert.equal(p1.status, "ring");
    assert.equal(p1.activeRing.isRepaired, false);
    assert.deepEqual(p1.activeRing.nodes.map(n => n.id), ["you", "maple-02", "riverside-03"]);

    // Preset 2: 3-node ring with 1 repairable policy gap
    const p2 = findRings({ youListing: makeYouListing(HUB_PRESETS[2]), communityListings: allListings, today: "2026-12-28" });
    assert.equal(p2.status, "gaps");
    assert.deepEqual(p2.gaps.map(g => `${g.fromId}->${g.toId}:${g.kind}`), ["maple-03->you:policy_gap"]);
  });
});
