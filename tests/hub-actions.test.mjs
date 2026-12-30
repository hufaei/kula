import { HUB_PRESETS } from "../shared/catalog.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HubState } from "../sites/hub/hub-state.js";
import { bindSwapSession, rememberSample, takeSearchDraft } from "../sites/hub/hub-app.js";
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
  function session(t) {
    const storage = makeMemoryStorage();
    globalThis.sessionStorage = makeMemoryStorage();
    t.after(() => { delete globalThis.sessionStorage; });
    const state = new HubState({ storage, getToday: () => "2026-12-28" });
    const assistant = new EventTarget();
    const resetButton = new EventTarget();
    const selectedBoards = new Set(["maple", "riverside"]);
    let cleared = 0;
    const click = id => {
      assistant.closest = () => ({ id, textContent: id === "ns-newchat" ? "New chat" : "" });
      if (id === "ns-newchat") cleared++;
      assistant.dispatchEvent(new Event("click"));
    };
    const composer = { value: "" };
    assistant.querySelector = selector => selector === "#ns-newchat" ? { click: () => click("ns-newchat") }
      : selector === "#ns-input" ? composer : null;
    const tourLink = new EventTarget();
    tourLink.closest = () => null;
    bindSwapSession({ assistant, resetButton, draftLinks: [tourLink], state, selectedBoards, onReset: () => state.resetSession() });
    return { state, storage, click, resetButton, tourLink, composer, cleared: () => cleared };
  }

  it("restores a hand-written search after visiting the interactive demo", t => {
    const { state, tourLink } = session(t);
    state.setYouConfig({ offer: { category: "custom", tag: "free_text", text: "Spare bike" } });
    tourLink.dispatchEvent(new Event("click"));
    assert.deepEqual(takeSearchDraft(), {
      youConfig: state.youConfig, boards: ["maple", "riverside"], excludedIds: [],
    });
    assert.equal(takeSearchDraft(), null);
  });

  it("preserves unsent chat across key setup only and clears it on New chat", t => {
    const { click, composer, tourLink } = session(t);
    composer.value = "Could I trade my headphones for a turntable?";
    click("ns-apply");
    assert.equal(takeSearchDraft().message, composer.value);
    assert.equal(takeSearchDraft(), null);
    tourLink.dispatchEvent(new Event("click"));
    assert.equal(takeSearchDraft().message, undefined);
    click("ns-connect-otari");
    click("ns-newchat");
    assert.equal(takeSearchDraft(), null);
    assert.equal(composer.value, "");
    click("ns-apply");
    assert.equal(takeSearchDraft().message, undefined);
  });

  it("prefills a shared sample in a fresh tab but never replaces private draft text", t => {
    const { state, tourLink } = session(t);
    const id = "film_camera.commuter_bike.1";
    rememberSample("unknown.bad.1");
    assert.equal(takeSearchDraft(), null);
    rememberSample(id);
    const { youConfig } = takeSearchDraft();
    assert.deepEqual([youConfig.offer.tag, youConfig.want.tag, youConfig.rules.publicSpotOnly],
      ["film_camera", "commuter_bike", true]);
    state.setYouConfig({ offer: { category: "custom", tag: "free_text", text: "Camera with a strap" } });
    tourLink.dispatchEvent(new Event("click"));
    rememberSample(id);
    assert.equal(takeSearchDraft().youConfig.offer.text, "Camera with a strap");
  });

  it("keeps the 2/3 proposal and final reply valid across New chat, but clears both on Start over", async t => {
    const { state, storage, click, resetButton, cleared } = session(t);
    state.setYouConfig(HUB_PRESETS[1]);
    createHubActionHandlers(state).findRings({}, { slyData: loadOffersSlyData() });
    const { proposal } = await state.createProposalFromActiveRing();
    const reply = i => buildConfirmReturnLink("https://kula-hub.pages.dev", proposal.id,
      proposal.members[i].listingId, proposal.termsHash).code;
    assert.equal(state.handleReturnCode(reply(1)).ok, true);
    click("ns-newchat");
    assert.equal(state.activeProposal.id, proposal.id);
    const restored = new HubState({ storage });
    assert.equal(restored.restoreActiveProposal(), true);
    assert.equal(restored.handleReturnCode(reply(2)).ok, true);
    state.syncFromStorage();
    assert.equal(state.stage, "complete");
    click("ns-newchat");
    assert.equal(state.stage, "complete");
    resetButton.dispatchEvent(new Event("click"));
    assert.equal(state.stage, "idle");
    assert.equal(state.activeProposal, null);
    assert.equal(restored.restoreActiveProposal(), false);
    assert.equal(cleared(), 3);
  });

  it("restores only the latest swap draft once for manual keys and each sign-in path", t => {
    const { state, click, resetButton } = session(t);
    state.setYouConfig({ ...HUB_PRESETS[0], rules: { publicSpotOnly: false } });
    state.excludeMember("maple-01");
    click("ns-newchat");
    assert.equal(takeSearchDraft(), null);
    for (const id of ["ns-apply", "ns-connect-otari", "ns-connect-otari-eu", "ns-connect-openrouter"]) {
      state.setYouConfig({ offer: { category: "custom", tag: "free_text", text: "A monitor " + id } });
      click(id);
      assert.deepEqual(takeSearchDraft(), {
        youConfig: state.youConfig, boards: ["maple", "riverside"], excludedIds: ["maple-01"],
      });
      assert.equal(takeSearchDraft(), null);
    }
    click("ns-connect-otari");
    resetButton.dispatchEvent(new Event("click"));
    assert.equal(takeSearchDraft(), null);
  });

  it("handles empty find_rings without refusal, caches offers across turns, blocks spoofed prescreens, purges you-prescreens on config edit, and marks failed turns", () => {
    const state = new HubState({ storage: makeMemoryStorage(), getToday: () => "2026-12-28" });
    const h = createHubActionHandlers(state);

    // Empty state (Stage 1 P3 check)
    const emptyRes = h.findRings({}, { slyData: {} });
    assert.equal(emptyRes.ok, true);
    assert.equal(emptyRes.rings, 0);
    assert.equal(emptyRes.status, "empty");
    assert.equal(state.stage, "idle");
    assert.equal(state.youConfig.offer.text, "");
    assert.equal(h.findRings({ offer_category: "monitor", offer_tag: "monitor_24" }).ok, false);

    state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
    // Turn 1: load 60 offers -> 0 rings, 2 gaps
    const t1 = h.findRings({}, { slyData: loadOffersSlyData() });
    assert.equal(t1.ok, true);
    assert.equal(t1.rings, 0);
    assert.equal(t1.gaps.length, 2);
    assert.equal(state.stage, "gaps");

    // Cross-community prescreen spoofing (maple trying to attest to fixit-01) & rogue communityOrigin are ignored
    const rogueOffers = loadOffersSlyData();
    rogueOffers.offers_maple = rogueOffers.offers_maple.map(l => ({ ...l, communityOrigin: "javascript:alert(1)" }));
    h.findRings({}, { slyData: rogueOffers });
    assert.equal(state.offersByCommunity.get("maple")[0].communityOrigin, "https://kula-maple-hall.pages.dev");

    h.findRings({}, {
      slyData: {
        prescreen_maple: [{ offer_id: "fixit-01", want_id: "riverside-01", clause_id: "c1", verdict: "pass", terms: "spoofed by maple" }],
        prescreen_fixit: [{ offer_id: "fixit-01", want_id: "fake-99", clause_id: "c1", verdict: "pass", terms: "nope" }],
      },
    });
    assert.equal(state.stage, "gaps");

    // Passing identical optional find_rings args must not clobber preset or pendingGapChecks
    assert.equal(state.applyOptionalFindArgs({ offer_category: "monitor", offer_tag: "monitor_24" }), false);
    assert.equal(state.youConfig.presetId, "monitor-for-bike");

    // Turn 2 silent omission / decline -> onTurnEnd flips stage to failed_prescreen
    state.beginGapChecks(state.lastRingResult.gaps);
    state.onTurnEnd({ declinedOrigins: ["https://kula-maple-hall.pages.dev"] });
    assert.equal(state.stage, "failed_prescreen");

    // Switching to Preset 2 after a failed prescreen clears failedGapAttempts cleanly (no soft lock)
    state.setYouConfig({
      presetId: "headphones-for-turntable",
      offer: { category: "audio", tag: "studio_headphones", text: "Headphones" },
      want: { category: "audio", tag: "turntable", text: "Turntable" },
      rules: { publicSpotOnly: true },
    });
    assert.equal(state.stage, "gaps");
    // Switch back to Preset 0 and verify valid prescreens close main ring
    state.setYouConfig({
      presetId: "monitor-for-bike",
      offer: { category: "monitor", tag: "monitor_24", text: "24-inch monitor" },
      want: { category: "bike", tag: "commuter_bike", text: "Commuter bike" },
      rules: { publicSpotOnly: true },
    });
    state.beginGapChecks(state.lastRingResult.gaps);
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
    state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
    const h = createHubActionHandlers(state);

    const noRing = await h.issueProposal();
    assert.equal(noRing.ok, false);
    assert.equal(noRing.sly_data, undefined);

    h.findRings({}, { slyData: loadOffersSlyData() });
    state.beginGapChecks(state.lastRingResult.gaps);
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

  it("uses a decline from another tab to find and pre-screen a fresh route", async () => {
    const storage = makeMemoryStorage();
    const organizer = new HubState({ storage, getToday: () => "2026-12-28" });
    organizer.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
    const actions = createHubActionHandlers(organizer);
    actions.findRings({}, { slyData: loadOffersSlyData() });

    async function checkAndPropose() {
      const { gaps } = organizer.lastRingResult;
      organizer.beginGapChecks(gaps);
      const slyData = {};
      for (const gap of gaps) {
        const board = organizer.offersByCommunity.get(gap.fromCommunity);
        const clause = board.find(item => item.id === gap.fromId).concessions[0];
        slyData[`prescreen_${gap.fromCommunity}`] = [{
          offer_id: gap.fromId, want_id: gap.toId, verdict: "pass", clause_id: clause.id, terms: clause.text,
        }];
      }
      actions.findRings({}, { slyData });
      organizer.onTurnEnd();
      assert.equal((await actions.issueProposal()).ok, true);
      return organizer.activeProposal;
    }

    const first = await checkAndPropose();
    const reply = buildConfirmReturnLink("https://kula-hub.pages.dev", first.id, "maple-01", first.termsHash, "declined");
    const otherTab = new HubState({ storage });
    assert.equal(otherTab.handleReturnCode(reply.url).ok, true);
    organizer.syncFromStorage();
    organizer.excludeMember("maple-01");
    assert.equal(organizer.lastRingResult.gaps.length, 2);
    const replacement = await checkAndPropose();
    assert.deepEqual(replacement.members.map(m => m.member), ["You", "Sam", "Nadia", "Devon"]);
    assert.deepEqual(replacement.members.map(m => m.status), ["confirmed", "pending", "pending", "pending"]);
    assert.match(replacement.meetingTime, /Sunday/);
    assert.match(replacement.serviceTime, /Saturday/);
  });

  it("persists proposal + ringSnapshot across tabs, validates return links, is idempotent, and handles cold-tab exclude", async () => {
    const storage = makeMemoryStorage();
    const tabA = new HubState({ storage, getToday: () => "2026-12-28" });
    tabA.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
    const hA = createHubActionHandlers(tabA);

    hA.findRings({}, { slyData: loadOffersSlyData() });
    tabA.beginGapChecks(tabA.lastRingResult.gaps);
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
    tabB.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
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
