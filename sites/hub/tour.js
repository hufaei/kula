// Only loaded for the opt-in demo. Never reads provider settings or starts a model.
import { HubState } from "./hub-state.js";
import { recording } from "./tour-recording.js";

const PREFIX = "kula:tour:";

export function createTour(storage) {
  // localStorage keeps independent board tabs in sync. No live proposal or
  // settings keys are reachable through this adapter.
  const isolated = storage && {
    getItem: key => storage.getItem(PREFIX + key),
    setItem: (key, value) => storage.setItem(PREFIX + key, value),
    removeItem: key => storage.removeItem(PREFIX + key),
  };
  const state = new HubState({ storage: isolated || null, getToday: () => recording.asOf });

  function restart() {
    state.resetSession();
    state.setYouConfig({ ...recording.swap, presetId: recording.swap.id });
    state.ingestSlyData(recording.listings);
    state.computeRings();
  }

  function replayChecks() {
    const gaps = state.lastRingResult?.gaps;
    if (state.activeProposal || !gaps?.length) return;
    const replies = {};
    for (const gap of gaps) {
      const result = recording.checks.find(r => r.offer_id === gap.fromId && r.want_id === gap.toId);
      if (!result) {
        state.setNotice("error", "This route has no recorded check. Restart the demo to try again.");
        return;
      }
      (replies["prescreen_" + gap.fromCommunity] ??= []).push(result);
    }
    // Match again with only the validated replies for this route. A participant's
    // decision will still be needed on each board, including after a reroute.
    state.beginGapChecks(gaps);
    state.ingestSlyData(replies);
    state.onTurnEnd();
  }

  restart();
  state.restoreActiveProposal();
  return { state, restart, replayChecks, prefix: PREFIX };
}
