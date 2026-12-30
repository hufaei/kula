// Hub actions expose counts, exact check IDs and outcomes. Listings stay in the browser.
import { allCatalogOptions, COMMUNITY_KEYS, COMMUNITY_META, PRESCREEN_VERDICTS } from "./lib/catalog.js";
import { hubState } from "./hub-state.js";

const OFFER_KEYS = COMMUNITY_KEYS.map(k => `offers_${k}`);
const PRESCREEN_KEYS = COMMUNITY_KEYS.map(k => `prescreen_${k}`);
const catalog = allCatalogOptions();
const text = { type: "string" };
const count = { type: "integer", minimum: 0 };
const object = (properties, required = Object.keys(properties)) =>
  ({ type: "object", properties, required, additionalProperties: false });
const list = items => ({ type: "array", items });
const receipt = fields => object({ ok: { type: "boolean" }, reason: text, summary: text, ...fields }, ["ok"]);
const matchOutput = receipt({
  status: { type: "string", enum: ["ring", "empty", "gaps", "incomplete", "failed", "none", "unmatched"] },
  rings: count, loadedListings: count, loadedCommunities: count,
  isRepaired: { type: "boolean" }, people: count, communities: list(text),
  checks: list(object({ offer_id: text, want_id: text, status: { type: "string", enum: [...PRESCREEN_VERDICTS, "missing"] } })),
  gaps: list(object({ fromId: text, toId: text, community: text, network: text, kind: text, request: text })),
});

function mappingFields(side) {
  return {
    [`${side}_category`]: {
      type: "string", enum: [...new Set(catalog.map(o => o.category)), "unmatched"],
      description: `Only when mapping free text. Supply with ${side}_tag.`,
    },
    [`${side}_tag`]: {
      type: "string", enum: [...catalog.map(o => o.tag), "unmatched"],
      description: `Catalog tag for ${side}_category. If unknown, set both fields to unmatched.`,
    },
  };
}

// Report the current check *before* the model replies. A successful tool call
// alone establishes neither a valid pre-screen nor a member's agreement.
export function matchReport(state, requested) {
  const result = state.lastRingResult;
  const checks = state.checkResults(requested);
  const report = {
    ok: true, status: result.status, rings: result.rings.length, checks,
    loadedListings: result.stats.nodeCount, loadedCommunities: result.stats.communityCount,
  };
  if (!state.youConfig.offer.text && !state.youConfig.want.text) {
    return { ...report, status: "empty", summary: "Enter what you have and what you want in the swap form to find a route." };
  }
  if ([state.youConfig.offer, state.youConfig.want].some(item => item.tag === "unmatched")) {
    return { ...report, status: "unmatched", summary: "An item is outside the catalog. Edit the item and try again." };
  }
  if (result.activeRing) {
    const { nodes, isRepaired, communityKeys } = result.activeRing;
    return {
      ...report, people: nodes.length, isRepaired, communities: communityKeys,
      summary: isRepaired
        ? `A ${nodes.length}-person swap passed its checks. Members still need to confirm.`
        : `Found an exact ${nodes.length}-person swap. Members still need to confirm.`,
    };
  }
  const failed = checks.some(c => c.status === "fail");
  const changed = result.status === "gaps" && (failed ||
    checks.some((c, i) => c.status === "missing" && !state.currentGap(requested[i])));
  if (!changed && (failed || (result.status === "none" && result.failedGaps.length))) {
    return { ...report, status: "failed", summary: "A published condition didn’t match. You can try another route." };
  }
  if (!changed && state.clarification) {
    return { ...report, status: "incomplete", summary: state.clarification.toId === "you"
      ? "Add the missing detail to your request before checking again."
      : "A member’s listing needs more detail. You can try another route." };
  }
  if (!changed && (checks.some(c => c.status === "missing") || state.retryGaps.length)) {
    return { ...report, status: "incomplete", summary: "Some checks are still open. Retry only the missing checks when you’re ready." };
  }
  if (result.status === "gaps") {
    const gaps = result.gaps.map(g => ({
      fromId: g.fromId, toId: g.toId, community: g.fromCommunity,
      network: COMMUNITY_META[g.fromCommunity].networkName, kind: g.kind, request: g.prescreenPrompt,
    }));
    if (changed) {
      const reason = failed ? "A condition on the previous route didn’t match." : "The available swap has changed.";
      return { ...report, gaps, summary: `${reason} Review the new route before asking the boards to check it.` };
    }
    return { ...report, gaps, summary: `Found a possible swap across ${report.loadedListings} listings. ${gaps.length === 1 ? "One condition needs" : gaps.length + " conditions need"} checking before a proposal.` };
  }
  if (result.status === "empty") {
    return { ...report, summary: state.offersByCommunity.size ? "No eligible listings on the boards checked." : "No community data loaded yet." };
  }
  return { ...report, summary: `No swap found among the ${report.loadedListings} eligible listings checked.` };
}

export function createHubActionHandlers(state = hubState) {
  return {
    findRings(args = {}, context) {
      if (state.activeProposal) {
        return { ok: false, reason: "Finish or dismiss the open proposal before searching again." };
      }
      // A read before the visitor fills in the form can report an empty
      // result. It must never infer items or accept a model-supplied preset.
      const blankRead = !state.youConfig.offer.text && !state.youConfig.want.text
        && args && typeof args === "object" && !Array.isArray(args) && !Object.keys(args).length;
      const input = blankRead ? { ok: true } : state.validateOptionalFindArgs(args);
      if (!input.ok) return input;
      if (input.patch) state.setYouConfig(input.patch);
      const data = context?.slyData || {};
      const requested = state.pendingGapChecks.size
        ? [...state.pendingGapChecks.values()]
        : (state.lastRingResult?.gaps || []).filter(g => data[`prescreen_${g.fromCommunity}`]);
      state.ingestSlyData(data);
      state.computeRings();
      return matchReport(state, requested);
    },

    async issueProposal() {
      const created = await state.createProposalFromActiveRing();
      if (!created.ok) return { ok: false, reason: created.reason };
      const p = created.proposal;
      return {
        ok: true, proposalId: p.id, memberCount: p.members.length,
        summary: `Proposal ready for ${p.members.length} members. Share each invitation in the member’s board chat.`,
        sly_data: { proposal_id: p.id },
      };
    },
  };
}

export function registerActions(actions) {
  const h = createHubActionHandlers(hubState);
  const pairs = catalog.map(o => `${o.category}/${o.tag}`).join(", ");
  actions.register({
    name: "find_rings",
    description: `Match the current form after all boards reply. Omit every field unless the form requests free-text mapping. For mapping use these category/tag pairs: ${pairs}.`,
    effect: "read",
    slyData: { reads: [...OFFER_KEYS, ...PRESCREEN_KEYS], writes: [] },
    inputSchema: object({ ...mappingFields("offer"), ...mappingFields("want") }, []),
    outputSchema: matchOutput,
    execute: h.findRings,
  });
  actions.register({
    name: "issue_proposal",
    description: "Create a proposal for the active ring only on explicit request. Takes no arguments. The browser asks for confirmation.",
    effect: "irreversible",
    slyData: { reads: [], writes: ["proposal_id"] },
    inputSchema: object({}),
    outputSchema: receipt({ proposalId: text, memberCount: count }),
    execute: h.issueProposal,
  });
}
