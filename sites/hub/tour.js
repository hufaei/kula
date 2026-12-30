// Only loaded for the opt-in demo. Never reads provider settings or starts a model.
import { HubState } from "./hub-state.js";
import { recording } from "./tour-recording.js";
import { sampleId, sampleSwap } from "./demo-selection.js?v=1dd3aad";

export function createTour(storage, selection = "", session = null) {
  const swap = selection ? sampleSwap(selection) : recording.swap;
  if (!swap) throw new Error("Unknown demo selection");
  const sample = sampleId(swap) === sampleId(recording.swap) ? "" : sampleId(swap);
  const prefix = "kula:tour:" + (sample ? sample + ":" : "");
  // Separate even the demonstration proposals so one example cannot replace
  // an invitation that is still open on another board.
  const isolated = storage && {
    getItem: key => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
    removeItem: key => storage.removeItem(prefix + key),
  };
  const state = new HubState({ storage: isolated || null, getToday: () => recording.asOf });

  function restart() {
    state.resetSession();
    state.setYouConfig({ ...swap, presetId: swap.id });
    state.ingestSlyData(recording.listings);
    state.computeRings();
  }

  function checkPlan() {
    const gaps = state.lastRingResult?.gaps;
    if (state.activeProposal || !gaps?.length) return null;
    if (swap.id === recording.swap.id) {
      const checks = gaps.map(gap => recording.checks.find(r => r.offer_id === gap.fromId && r.want_id === gap.toId));
      if (checks.every(Boolean)) return { kind: "recorded", gaps, checks };
    }
    // This example has a published alternative, but no recorded agent reply.
    // The visitor must explicitly select it before the demo can continue.
    const [gap] = gaps;
    if (swap.id === "headphones-for-turntable" && gaps.length === 1 &&
        gap.kind === "policy_gap" && gap.fromId === "maple-03" && gap.toId === "you") {
      const member = state.allCommunityListings().find(l => l.id === gap.fromId);
      const clause = member?.concessions.find(c => c.id === "c1");
      if (clause) return { kind: "manual", gaps, member: member.member, clause };
    }
    return { kind: "unavailable", gaps };
  }

  function applyChecks(gaps, checks) {
    const replies = {};
    gaps.forEach((gap, i) => (replies["prescreen_" + gap.fromCommunity] ??= []).push(checks[i]));
    state.beginGapChecks(gaps);
    state.ingestSlyData(replies);
    state.onTurnEnd();
  }

  function replayChecks() {
    const plan = checkPlan();
    if (plan?.kind === "recorded") applyChecks(plan.gaps, plan.checks);
  }

  function chooseMeetup(plan) {
    const current = checkPlan();
    if (current?.kind !== "manual" || plan?.kind !== "manual" || plan.gaps !== current.gaps) return;
    const { clause, gaps } = current;
    applyChecks(gaps, [{ offer_id: gaps[0].fromId, want_id: gaps[0].toId, verdict: "pass",
      clause_id: clause.id, clause_text: clause.text }]);
  }

  // Only save the steps taken in this tab. Rebuild the route and verify each
  // recorded answer again. Never restore a verdict or listing from the draft.
  const draftKey = prefix + "steps";
  function saveProgress() {
    try {
      const excluded = [...state.excludedIds];
      const checked = state.stage === "ring" && state.prescreens.size > 0;
      if (state.activeProposal || (!excluded.length && !checked)) session?.removeItem(draftKey);
      else session?.setItem(draftKey, JSON.stringify({ excluded, checked }));
    } catch { /* Storage disabled. The demo still works in this page. */ }
  }

  restart();
  let restored = state.restoreActiveProposal();
  if (!restored) {
    let steps;
    try { steps = JSON.parse(session?.getItem(draftKey) || "null"); } catch {}
    if (Array.isArray(steps?.excluded) && typeof steps.checked === "boolean") {
      const ids = new Set(state.allCommunityListings().map(l => l.id));
      if (steps.excluded.every(id => ids.has(id))) {
        state.excludedIds = new Set(steps.excluded);
        state.computeRings();
        if (steps.checked) {
          const plan = checkPlan();
          if (plan?.kind === "manual") chooseMeetup(plan);
          else replayChecks();
        }
        restored = !!(state.excludedIds.size || state.prescreens.size);
      }
    }
  }
  state.subscribe(saveProgress);
  saveProgress();
  return { state, restart, replayChecks, checkPlan, chooseMeetup, prefix, sample, restored,
    hasRecording: swap.id === recording.swap.id, hasManualCheck: swap.id === "headphones-for-turntable" && swap.rules.publicSpotOnly };
}
