import { HUB_PRESETS } from "../shared/catalog.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HubState } from "../sites/hub/hub-state.js";
import { createHubActionHandlers } from "../sites/hub/site-actions.js";
import { decodeProposalFragment, encodeProposalFragment } from "../shared/proposal.js";

const freeText = text => ({ category: "custom", tag: "free_text", text });
const tent = { offer_category: "outdoors", offer_tag: "two_person_tent" };
const espresso = { want_category: "kitchen", want_tag: "espresso_machine" };

function setup() {
  const state = new HubState({ storage: null, getToday: () => "2026-12-28" });
  state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
  const actions = createHubActionHandlers(state);
  const slyData = {};
  for (const board of ["maple", "riverside", "fixit"]) {
    const url = new URL(`../sites/${board}/listings.json`, import.meta.url);
    slyData[`offers_${board}`] = JSON.parse(readFileSync(url, "utf8")).listings;
  }
  return { state, actions, slyData };
}

describe("Matcher input and form ownership", () => {
  it("accepts empty or identical arguments while preserving the preset and open checks", () => {
    const { state, actions, slyData } = setup();
    const result = actions.findRings({}, { slyData });
    state.beginGapChecks(state.lastRingResult.gaps);
    const original = structuredClone(state.youConfig);
    const pending = [...state.pendingGapChecks.keys()];
    assert.equal(result.ok, true);
    assert.equal(pending.length, 2);
    const same = { offer_category: "monitor", offer_tag: "monitor_24", public_spot_only: true };
    assert.deepEqual(state.validateOptionalFindArgs(same), { ok: true, patch: null });
    assert.equal(state.applyOptionalFindArgs(same), false);
    assert.equal(state.applyOptionalFindArgs({ public_spot_only: false }), false);
    assert.deepEqual(state.youConfig, original);
    assert.deepEqual([...state.pendingGapChecks.keys()], pending);
  });

  it("requires a complete mapping for each free-text item and applies both sides atomically", () => {
    const { state } = setup();
    state.setYouConfig({ presetId: "custom", offer: freeText("My tent for two"), want: freeText("Espresso maker") });
    const original = structuredClone(state.youConfig);
    for (const invalid of [
      {}, tent, { ...tent, want_tag: "espresso_machine" },
      { ...tent, ...espresso, want_category: "bike" },
      { ...tent, ...espresso, want_tag: "unmatched" },
      { ...tent, ...espresso, public_spot_only: false },
    ]) {
      assert.equal(state.validateOptionalFindArgs(invalid).ok, false);
      assert.equal(state.applyOptionalFindArgs(invalid), false);
      assert.deepEqual(state.youConfig, original);
    }
    const unknown = { ...tent, want_category: "unmatched", want_tag: "unmatched" };
    assert.equal(state.validateOptionalFindArgs(unknown).ok, true);
    assert.deepEqual(state.youConfig, original);
    assert.equal(state.applyOptionalFindArgs(unknown), true);
    assert.equal(state.youConfig.want.tag, "unmatched");
    assert.equal(state.applyOptionalFindArgs(espresso), true);
    assert.equal(state.youConfig.offer.text, original.offer.text);
    assert.equal(state.youConfig.want.text, original.want.text);
  });

  it("reports invalid or conflicting tool arguments, then uses the edited item in the invitation", async () => {
    const { state, actions, slyData } = setup();
    state.setYouConfig({ presetId: "custom", offer: freeText("My 24-inch monitor") });
    const mapped = actions.findRings({ offer_category: "monitor", offer_tag: "monitor_24" }, { slyData });
    assert.equal(mapped.ok, true);
    const original = structuredClone(state.youConfig);
    for (const args of [
      { want_tag: "espresso_machine" },
      { want_category: "bike", want_tag: "espresso_machine" },
      { public_spot_only: false },
      { ...tent, ...espresso },
    ]) {
      const result = actions.findRings(args, {});
      assert.equal(result.ok, false);
      assert.ok(result.reason);
      assert.deepEqual(state.youConfig, original);
    }
    state.setYouConfig({ offer: freeText("My tent for two"), want: freeText("Espresso maker") });
    const result = actions.findRings({ ...tent, ...espresso }, {});
    assert.equal(result.rings, 1);
    assert.equal((await actions.issueProposal()).ok, true);
    const invitation = await decodeProposalFragment(encodeProposalFragment(state.activeProposal, "maple-02"));
    assert.equal(invitation.ok, true);
    assert.equal(invitation.leg.receivesItemId, "two_person_tent");
    assert.equal(invitation.leg.receivesText, "My tent for two");
  });
});

it("can read board replies before a swap is entered without silently choosing one", () => {
  const state = new HubState({ storage: null, getToday: () => "2026-12-28" });
  const { slyData } = setup();
  const result = createHubActionHandlers(state).findRings({}, { slyData });
  assert.equal(result.status, "empty");
  assert.equal(result.rings, 0);
  assert.equal(result.loadedListings, 45);
  assert.equal(state.youConfig.offer.text, "");
  assert.equal(state.youConfig.want.text, "");
});

it("requires an explicit item pair on entry and after a reset", () => {
  const state = new HubState({ storage: null });
  for (let i = 0; i < 2; i++) {
    assert.equal(state.youConfig.offer.text, "");
    assert.equal(state.youConfig.want.text, "");
    assert.equal(state.youConfig.rules.publicSpotOnly, true);
    assert.equal(state.validateOptionalFindArgs({}).ok, false);
    state.setYouConfig({ ...HUB_PRESETS[0], presetId: HUB_PRESETS[0].id });
    assert.equal(state.validateOptionalFindArgs({}).ok, true);
    state.resetSession();
  }
});
