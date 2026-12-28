import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HubState } from "../sites/hub/hub-state.js";
import { createHubActionHandlers } from "../sites/hub/site-actions.js";
import { buildConfirmReturnLink } from "../shared/proposal.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  };
}

function loadOffersSlyData() {
  const dirs = { maple: "maple", riverside: "riverside", fixit: "fixit", tool_library: "tool-library" };
  const sly = {};
  for (const [key, dir] of Object.entries(dirs)) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "sites", dir, "listings.json"), "utf8"));
    sly[`offers_${key}`] = raw.listings;
  }
  return sly;
}

describe("Hub actions & HubState behavior", () => {
  it("handles empty find_rings without refusal, caches offers across turns, blocks spoofed prescreens, purges you-prescreens on config edit, and marks failed turns", () => {
    const state = new HubState({ storage: makeMemoryStorage(), getToday: () => "2026-12-28" });
    const h = createHubActionHandlers(state);

    // Empty state (Stage 1 P3 check)
    const emptyRes = h.findRings({}, { slyData: {} });
    assert.equal(emptyRes.ok, true);
    assert.equal(emptyRes.rings, 0);

    // Turn 1: load 60 offers -> 0 rings, 2 gaps
    const t1 = h.findRings({}, { slyData: loadOffersSlyData() });
    assert.equal(t1.ok, true);
    assert.equal(t1.rings, 0);
    assert.equal(t1.gaps.length, 2);
    assert.equal(state.stage, "gaps");

    // Turn 2 with spoofed prescreen -> ignored, stage remains gaps
    h.findRings({}, {
      slyData: {
        prescreen_fixit: [{ offer_id: "fixit-01", want_id: "fake-99", clause_id: "c1", verdict: "pass", terms: "nope" }],
      },
    });
    assert.equal(state.stage, "gaps");

    // Turn 2 silent omission / decline -> onTurnEnd flips stage to failed_prescreen
    state.beginGapChecks(state.lastRingResult.gaps);
    state.onTurnEnd({ declinedOrigins: ["https://kula-maple-hall.pages.dev"] });
    assert.equal(state.stage, "failed_prescreen");

    // Valid prescreens arrive on Turn 2 (without re-sending offers!) -> closes main ring
    const t2 = h.findRings({}, {
      slyData: {
        prescreen_fixit: [{ offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam checks Saturday; Leo buys parts." }],
        prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Library Plaza Saturday." }],
      },
    });
    assert.equal(t2.ok, true);
    assert.equal(t2.rings, 1);
    assert.equal(state.stage, "ring");

    // Changing youConfig purges prescreens touching "you" so maple-01->you cannot poison a new search
    state.setYouConfig({ want: { category: "audio", tag: "turntable", text: "Turntable" } });
    assert.equal(state.prescreens.has("maple-01->you"), false);
  });

  it("refuses issue_proposal in execute when no ring exists, and writes only proposal_id to sly_data when ring exists", async () => {
    const state = new HubState({ storage: makeMemoryStorage(), getToday: () => "2026-12-28" });
    const h = createHubActionHandlers(state);

    const noRing = await h.issueProposal();
    assert.equal(noRing.ok, false);
    assert.equal(noRing.sly_data, undefined);

    h.findRings({}, { slyData: loadOffersSlyData() });
    h.findRings({}, {
      slyData: {
        prescreen_fixit: [{ offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam checks Saturday; Leo buys parts." }],
        prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Library Plaza Saturday." }],
      },
    });

    const issued = await h.issueProposal();
    assert.equal(issued.ok, true);
    assert.deepEqual(Object.keys(issued.sly_data), ["proposal_id"]);
    assert.equal(issued.sly_data.proposal_id, state.activeProposal.id);
    assert.equal(state.stage, "proposed");
  });

  it("persists proposal + ringSnapshot across tabs, validates return links, is idempotent, and handles cold-tab exclude", async () => {
    const storage = makeMemoryStorage();
    const tabA = new HubState({ storage, getToday: () => "2026-12-28" });
    const hA = createHubActionHandlers(tabA);

    hA.findRings({}, { slyData: loadOffersSlyData() });
    hA.findRings({}, {
      slyData: {
        prescreen_fixit: [{ offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "Sam checks Saturday; Leo buys parts." }],
        prescreen_maple: [{ offer_id: "maple-01", want_id: "you", clause_id: "c1", verdict: "pass", terms: "Meet at Library Plaza Saturday." }],
      },
    });
    await hA.issueProposal();
    const p = tabA.activeProposal;

    // Fresh Tab B with empty RAM opens Maya's #confirm= link
    const tabB = new HubState({ storage, getToday: () => "2026-12-28" });
    const { url } = buildConfirmReturnLink("https://kula-hub.pages.dev", p.id, "maple-01", p.termsHash);
    const bad = tabB.handleReturnCode(`${p.id}.maple-01.000000000000`);
    assert.equal(bad.ok, false);

    const ok1 = tabB.handleReturnCode(url);
    assert.equal(ok1.ok, true);
    assert.equal(ok1.changed, true);
    assert.ok(tabB.ringSnapshot?.nodes?.length === 4);

    // Duplicate confirmation is idempotent
    const dup = tabB.handleReturnCode(url);
    assert.equal(dup.ok, true);
    assert.equal(dup.changed, false);

    // Original Tab A syncs from storage
    tabA.syncFromStorage();
    assert.equal(tabA.activeProposal.members.filter(m => m.status === "confirmed").length, 2);

    // Confirm remaining 2 members -> complete stage
    tabB.handleReturnCode(`${p.id}.fixit-01.${p.termsHash}`);
    tabB.handleReturnCode(`${p.id}.riverside-01.${p.termsHash}`);
    assert.equal(tabB.stage, "complete");

    // Cold Tab B excluding Maya keeps excludedIds and resets cleanly to idle
    tabB.excludeMember("maple-01");
    assert.equal(tabB.excludedIds.has("maple-01"), true);
    assert.equal(tabB.stage, "idle");
  });
});
