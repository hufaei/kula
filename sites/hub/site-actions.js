// Hub page-local website_* actions: find_rings (read) and issue_proposal (irreversible).
import { allCatalogOptions, COMMUNITY_KEYS, COMMUNITY_META } from "./lib/catalog.js";
import { hubState } from "./hub-state.js";

const OFFER_KEYS = COMMUNITY_KEYS.map(k => `offers_${k}`);
const PRESCREEN_KEYS = COMMUNITY_KEYS.map(k => `prescreen_${k}`);
const VALID_TAGS_HELP = allCatalogOptions().map(o => `${o.category}/${o.tag}`).join(", ");

export function createHubActionHandlers(state = hubState) {
  return {
    findRings(args, context) {
      state.applyOptionalFindArgs(args);
      state.ingestSlyData(context?.slyData || {});
      const result = state.computeRings();

      if (result.status === "empty") {
        return {
          ok: true,
          rings: 0,
          summary: "0 rings; no community data loaded yet.",
        };
      }
      if (result.status === "ring") {
        const route = result.activeRing.nodes.map(n => n.member).join(" -> ") + " -> You";
        return {
          ok: true,
          rings: result.rings.length,
          isRepaired: result.activeRing.isRepaired,
          route,
          communities: result.activeRing.communityKeys,
          summary: result.activeRing.isRepaired
            ? `1 swap ring found (${route}). Gap checks are pre-screens only, not final member confirmation.`
            : `1 exact swap ring found (${route}). Members still need to confirm.`,
        };
      }
      if (state.failedGapAttempts.size > 0 || (result.status === "none" && result.failedGaps.length > 0)) {
        const reasons = [
          ...[...state.failedGapAttempts.values()].map(f => `${f.gap.fromId}->${f.gap.toId}: ${f.reason}`),
          ...(result.status === "none" ? result.failedGaps.map(g => `${g.fromId}->${g.toId}: ${g.reason}`) : []),
        ];
        return {
          ok: true,
          rings: 0,
          failedGaps: reasons,
          summary: `0 rings; pre-screen did not pass (${reasons.join("; ")}). Offer to exclude that member and search again.`,
        };
      }
      if (result.status === "gaps") {
        const gapList = result.gaps.map(g => ({
          fromId: g.fromId,
          toId: g.toId,
          community: g.fromCommunity,
          network: COMMUNITY_META[g.fromCommunity]?.networkName || g.fromCommunity,
          kind: g.kind,
          reason: g.reason,
        }));
        return {
          ok: true,
          rings: 0,
          loadedListings: result.stats.nodeCount,
          loadedCommunities: result.stats.communityCount,
          gaps: gapList,
          summary: `0 rings across ${result.stats.nodeCount} listings (${result.stats.communityCount} boards); ${gapList.length} repairable gap(s) found. Boards are already cached — to pre-screen, call ONLY the listed gap network(s) with offer_id=fromId and want_id=toId; do NOT re-query all 4 boards.`,
        };
      }
      return {
        ok: true,
        rings: 0,
        loadedListings: result.stats.nodeCount,
        summary: `0 rings and no repairable swap gaps across ${result.stats.nodeCount} listings.`,
      };
    },

    async issueProposal() {
      const created = await state.createProposalFromActiveRing();
      if (!created.ok) {
        return { ok: false, reason: created.reason };
      }
      const p = created.proposal;
      return {
        ok: true,
        proposalId: p.id,
        memberCount: p.members.length,
        meetingPlace: p.meetingPlace,
        meetingTime: p.meetingTime,
        summary: `Proposal ${p.id} ready for ${p.members.length} members (${p.meetingPlace}, ${p.meetingTime}). Share each member's link via their community board.`,
        sly_data: { proposal_id: p.id },
      };
    },
  };
}

export function registerActions(actions) {
  const h = createHubActionHandlers(hubState);

  actions.register({
    name: "find_rings",
    description: "Find multi-party swap rings and repairable gaps from community offers and pre-screens. Changes nothing. Call with {} after community boards reply, never in the same step as partner calls.",
    effect: "read",
    slyData: { reads: [...OFFER_KEYS, ...PRESCREEN_KEYS], writes: [] },
    inputSchema: {
      type: "object",
      properties: {
        offer_category: { type: "string", maxLength: 32, description: `Optional catalog category id for what the visitor offers (or 'unmatched'). Valid category/tag pairs: ${VALID_TAGS_HELP}.` },
        offer_tag: { type: "string", maxLength: 48, description: "Optional catalog tag id matching offer_category (or 'unmatched')." },
        want_category: { type: "string", maxLength: 32, description: "Optional catalog category id for what the visitor wants (or 'unmatched')." },
        want_tag: { type: "string", maxLength: 48, description: "Optional catalog tag id matching want_category (or 'unmatched')." },
        public_spot_only: { type: "boolean", description: "Optional rule requiring public-place handoffs only." },
      },
      required: [],
      additionalProperties: false,
    },
    execute: h.findRings,
  });

  actions.register({
    name: "issue_proposal",
    description: "Create a swap proposal for the current active swap ring. Call only when the visitor asks to create a proposal. The browser always asks the visitor to confirm first.",
    effect: "irreversible",
    slyData: { reads: [], writes: ["proposal_id"] },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: h.issueProposal,
  });
}
