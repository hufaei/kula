// Deterministic, domain-agnostic multi-party swap ring finder.
import { HANDOFF_MODES, HUB_USER_ID, isValidCategoryTag, labelForTag, offerCapability, PRESCREEN_VERDICTS, repairNeed, supportsRepair } from "./catalog.js";

export function makeYouListing(hubInput) {
  const publicSpotOnly = Boolean(hubInput?.rules?.publicSpotOnly);
  return {
    id: HUB_USER_ID,
    community: "hub",
    communityOrigin: "",
    member: "You",
    offer: {
      category: hubInput?.offer?.category || "",
      tag: hubInput?.offer?.tag || "",
      text: hubInput?.offer?.text || "",
    },
    want: {
      category: hubInput?.want?.category || "",
      tag: hubInput?.want?.tag || "",
      text: hubInput?.want?.text || "",
    },
    concessions: [],
    handoff: publicSpotOnly ? HANDOFF_MODES.PUBLIC_SPOT : HANDOFF_MODES.DOORSTEP,
    rules: { publicSpotOnly },
    contact_channel: "Organizer (You)",
    expiresAt: "2099-12-31",
  };
}

export function validatePrescreenRecord(record, listingsById, validYouId = HUB_USER_ID) {
  if (!record || typeof record !== "object") {
    return { ok: false, reason: "Pre-screen record must be an object." };
  }
  const { offer_id, want_id, clause_id, verdict, terms } = record;
  if (typeof offer_id !== "string" || offer_id === validYouId || !listingsById.has(offer_id)) {
    return { ok: false, reason: `Unknown offer_id: ${offer_id}` };
  }
  if (typeof want_id !== "string" || (want_id !== validYouId && !listingsById.has(want_id))) {
    return { ok: false, reason: `Unknown want_id: ${want_id}` };
  }
  if (!PRESCREEN_VERDICTS.includes(verdict)) {
    return { ok: false, reason: `Invalid verdict: ${verdict}` };
  }
  const offer = listingsById.get(offer_id);
  const concessions = Array.isArray(offer?.concessions) ? offer.concessions : [];
  const clause = typeof clause_id === "string" && clause_id && concessions.find(c => c.id === clause_id);
  if (verdict === "pass") {
    if (!clause || typeof clause.text !== "string" || !clause.text.trim()) {
      return { ok: false, reason: `clause_id ${clause_id} does not belong to ${offer_id}` };
    }
    if (record.clause_text != null && record.clause_text !== clause.text) {
      return { ok: false, reason: "The published clause changed. Refresh the listing before checking again." };
    }
    if (record.capability != null && record.capability !== offerCapability(offer.offer)) {
      return { ok: false, reason: "The offer changed. Check the current listing again." };
    }
    const recipient = listingsById.get(want_id);
    if (recipient && !canUseClause(offer, recipient, clause)) {
      return { ok: false, reason: "The published offer and condition don’t cover this request." };
    }
    return { ok: true, record: { ...record, clause_text: clause.text, terms: clause.text } };
  }
  const cleanTerms = typeof terms === "string" ? terms.trim() : "";
  if (!cleanTerms || cleanTerms.length > 200) {
    return { ok: false, reason: "A conflict or clarification requires a 1–200 character reason." };
  }
  if (clause_id != null && clause_id !== "") {
    return { ok: false, reason: "Only a pass may select a clause." };
  }
  return { ok: true, record: { ...record, terms: cleanTerms } };
}

function isExpired(listing, today) {
  if (!listing?.expiresAt) return false;
  return String(listing.expiresAt) < String(today);
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(day => ({
  day, pattern: new RegExp(`\\b(?:only (?:meet )?(?:on )?${day}|${day} only)\\b`, "i"),
}));

function requiredDay(want) {
  return DAYS.find(({ pattern }) => pattern.test(want?.text || ""))?.day;
}

const INCOMPLETE = "insufficient detail";

function buildPrescreenPrompt(from, to) {
  const details = [];
  if (from.offer.tag !== to.want.tag) {
    const need = repairNeed(to);
    if (need) details.push(need.item, need.fault,
      need.parts === "parts unspecified" ? need.parts : `requester ${need.parts}`);
    else details.push(isValidCategoryTag(to.want.category, to.want.tag)
      ? labelForTag(to.want.category, to.want.tag) : "item unspecified");
  }
  if (to.rules?.publicSpotOnly && from.handoff === HANDOFF_MODES.DOORSTEP) details.push("public meetup required");
  const day = requiredDay(to.want);
  if (day) details.push(day + " only");

  // Budget both IDs first. Never truncate a constraint or send private text.
  const prefix = `offer_id=${from.id} want_id=${to.id}: `;
  const prompt = prefix + details.join(", ");
  if (("Pre-screen " + prompt).length <= 140) return "Pre-screen " + prompt;
  return prompt.length <= 140 ? prompt : prefix + INCOMPLETE;
}

// A board still has to select a published clause. These checks can veto an
// unsupported or stale pass, never grant a match or override a board's fail.
function canUseClause(from, to, clause) {
  if (!from.offer || !to.want) return false;
  if (buildPrescreenPrompt(from, to).endsWith(INCOMPLETE)) return false;
  const day = requiredDay(to.want);
  if (day) {
    const mentions = text => DAYS.filter(({ day }) => new RegExp("\\b" + day + "\\b", "i").test(text));
    const dates = mentions(clause.text);
    if (!dates.some(d => d.day === day)) return false;
    // For alternative dates, never borrow a public venue from another day.
    // Leave ambiguous schedules open for clarification.
    if (dates.length > 1 && to.rules?.publicSpotOnly && from.handoff === HANDOFF_MODES.DOORSTEP) {
      const sameDay = clause.text.split(/[.!?;\n]+/).filter(part => {
        const days = mentions(part);
        return days.length === 1 && days[0].day === day;
      });
      if (!sameDay.some(part => /\b(public|library|plaza|market|park|station|square)\b/i.test(part)
        && !/\b(no|not|never|only at home|can['’]t|cannot)\b/i.test(part))) return false;
    }
  }
  const need = repairNeed(to);
  return !need || from.offer.tag === to.want.tag || supportsRepair(from.offer, need, clause.text);
}

function classifyEdge(from, to, prescreenMap) {
  if (!from.offer?.category || !to.want?.category) return null;
  if (from.offer.category !== to.want.category) return null;

  const tagDiff = from.offer.tag !== to.want.tag;
  const policyConflict = Boolean(to.rules?.publicSpotOnly) && from.handoff === HANDOFF_MODES.DOORSTEP;

  let kind = "exact";
  let reason = "Exact match";
  if (tagDiff) {
    kind = "semantic_gap";
    reason = `${from.member} offers ${from.offer.tag.replace(/_/g, " ")}; ${to.member} wants ${to.want.tag.replace(/_/g, " ")}`;
    if (policyConflict) reason += " (and needs public meetup)";
  } else if (policyConflict) {
    kind = "policy_gap";
    reason = `${from.member} defaults to doorstep pickup; your rule is public places only`;
  }

  // Only community offers with published concessions can be pre-screened.
  if (kind !== "exact" && (from.community === "hub" || !from.concessions?.length
    || ![from.id, to.id].every(id => /^[a-z0-9_-]{1,48}$/.test(id)))) {
    return null;
  }

  const key = `${from.id}->${to.id}`;
  const ps = kind === "exact" ? null : prescreenMap.get(key) || null;
  let status = kind === "exact" ? "exact" : "open_gap";
  if (ps?.verdict === "pass") {
    status = "prescreened_pass";
    reason = `Pre-screen passed: ${ps.terms}`;
  } else if (ps?.verdict === "fail") {
    status = "prescreened_fail";
    reason = `Pre-screen did not pass: ${ps.terms}`;
  } else if (ps?.verdict === "clarify") {
    reason = `Needs clarification: ${ps.terms}`;
  }

  const edge = {
    fromId: from.id,
    toId: to.id,
    fromCommunity: from.community,
    toCommunity: to.community,
    kind,
    status,
    reason,
    prescreen: ps,
  };
  if (kind !== "exact") {
    edge.prescreenPrompt = buildPrescreenPrompt(from, to);
  }
  return edge;
}

function cycleSortKey(cycle) {
  return cycle.nodes.map(n => n.id).join(",");
}

function compareActiveCycles(a, b) {
  if (a.nodes.length !== b.nodes.length) return a.nodes.length - b.nodes.length;
  if (a.communityKeys.length !== b.communityKeys.length) return b.communityKeys.length - a.communityKeys.length;
  return cycleSortKey(a).localeCompare(cycleSortKey(b));
}

function compareCandidateCycles(a, b) {
  if (a.openGaps.length !== b.openGaps.length) return a.openGaps.length - b.openGaps.length;
  if (a.cycle.nodes.length !== b.cycle.nodes.length) return a.cycle.nodes.length - b.cycle.nodes.length;
  if (a.cycle.communityKeys.length !== b.cycle.communityKeys.length) {
    return b.cycle.communityKeys.length - a.cycle.communityKeys.length;
  }
  return cycleSortKey(a.cycle).localeCompare(cycleSortKey(b.cycle));
}

export function findRings({
  youListing,
  communityListings = [],
  prescreens = [],
  excludedIds = [],
  maxCycleLen = 4,
  maxGaps = 2,
  today = new Date().toISOString().slice(0, 10),
} = {}) {
  const excluded = new Set(excludedIds);
  const activeCommunity = [...communityListings]
    .filter(l => l && l.id && l.id !== HUB_USER_ID && !excluded.has(l.id) && !isExpired(l, today))
    .sort((a, b) => a.id.localeCompare(b.id));

  const communities = new Set(activeCommunity.map(l => l.community).filter(Boolean));
  if (!activeCommunity.length) {
    return {
      status: "empty",
      rings: [],
      activeRing: null,
      gaps: [],
      failedGaps: [],
      stats: { nodeCount: 0, communityCount: 0, exactEdgeCount: 0, candidateEdgeCount: 0 },
    };
  }

  const you = youListing?.id === HUB_USER_ID ? youListing : makeYouListing(youListing);
  const allNodes = [you, ...activeCommunity];
  const nodesById = new Map(allNodes.map(n => [n.id, n]));

  const prescreenMap = new Map();
  for (const rec of prescreens) {
    const check = validatePrescreenRecord(rec, nodesById, HUB_USER_ID);
    if (check.ok) {
      prescreenMap.set(`${rec.offer_id}->${rec.want_id}`, check.record);
    }
  }

  const adj = new Map(allNodes.map(n => [n.id, []]));
  let exactEdgeCount = 0;
  let candidateEdgeCount = 0;

  for (const from of allNodes) {
    for (const to of allNodes) {
      if (from.id === to.id) continue;
      const edge = classifyEdge(from, to, prescreenMap);
      if (!edge) continue;
      adj.get(from.id).push(edge);
      if (edge.kind === "exact") exactEdgeCount++;
      else candidateEdgeCount++;
    }
  }

  const activeRings = [];
  const candidateCycles = [];
  const blockedFailedMap = new Map();
  const pathNodes = [you];
  const pathEdges = [];
  const visited = new Set([HUB_USER_ID]);

  function dfs(currentId, openCount, failedEdgesInPath) {
    for (const edge of adj.get(currentId)) {
      const isFailed = edge.status === "prescreened_fail";
      const nextOpen = openCount + (edge.status === "open_gap" ? 1 : 0);
      const nextFailed = isFailed ? [...failedEdgesInPath, edge] : failedEdgesInPath;
      if (nextOpen + nextFailed.length > maxGaps) continue;

      if (edge.toId === HUB_USER_ID) {
        if (pathNodes.length >= 2) {
          const edges = [...pathEdges, edge];
          const nodes = [...pathNodes];
          const communityKeys = [...new Set(nodes.map(n => n.community).filter(c => c && c !== "hub"))].sort();
          const isRepaired = edges.some(e => e.status === "prescreened_pass");
          const cycle = { nodes, edges, communityKeys, isRepaired };
          if (nextFailed.length > 0) {
            for (const fe of nextFailed) blockedFailedMap.set(`${fe.fromId}->${fe.toId}`, fe);
          } else if (nextOpen === 0) {
            activeRings.push(cycle);
          } else {
            const openGaps = edges.filter(e => e.status === "open_gap");
            candidateCycles.push({ cycle, openGaps });
          }
        }
        continue;
      }

      if (pathNodes.length >= maxCycleLen) continue;
      if (visited.has(edge.toId)) continue;

      visited.add(edge.toId);
      pathNodes.push(nodesById.get(edge.toId));
      pathEdges.push(edge);
      dfs(edge.toId, nextOpen, nextFailed);
      pathEdges.pop();
      pathNodes.pop();
      visited.delete(edge.toId);
    }
  }

  dfs(HUB_USER_ID, 0, []);

  activeRings.sort(compareActiveCycles);
  candidateCycles.sort(compareCandidateCycles);

  const activeRing = activeRings[0] || null;
  const candidateRing = activeRing ? null : (candidateCycles[0]?.cycle || null);
  const gaps = activeRing ? [] : (candidateCycles[0]?.openGaps.slice(0, maxGaps) || []);
  // Only expose failedGaps that actually blocked a cycle through "you" in this search.
  const failedGaps = [...blockedFailedMap.values()];

  let status = "none";
  if (activeRing) status = "ring";
  else if (gaps.length) status = "gaps";

  return {
    status,
    rings: activeRings,
    activeRing,
    candidateRing,
    gaps,
    failedGaps,
    stats: {
      nodeCount: activeCommunity.length,
      communityCount: communities.size,
      exactEdgeCount,
      candidateEdgeCount,
    },
  };
}
