import { COMMUNITY_META } from "./lib/catalog.js";

// Show only this turn's replies. Cached offers and previous checks can remain
// visible elsewhere on the page, but don't count towards an in-flight request.
export function waitingProgress(state, turn) {
  if (!state.isTurnRunning || state.activeProposal || turn.matchSucceeded) return null;
  const { requestedChecks, requestedBoards, replies } = turn;
  if (requestedChecks.length) {
    const checks = new Map();
    let done = 0;
    for (const { fromCommunity, fromId, toId } of requestedChecks) {
      const edge = `${fromId}->${toId}`;
      const reply = replies.get(fromCommunity);
      const verdict = reply?.checks?.get(edge);
      if (verdict) done++;
      checks.set(edge, verdict || reply?.status || (state.activeCommunities.has(fromCommunity) ? "checking" : "waiting"));
    }
    const unresolved = requestedChecks.filter(g => checks.get(`${g.fromId}->${g.toId}`) === "checking");
    const action = unresolved.length === 1
      ? `Waiting for ${COMMUNITY_META[unresolved[0].fromCommunity].shortName}…`
      : done === checks.size ? "Reviewing checks…" : "Checking conditions…";
    return { checks, action, metric: `${done}/${checks.size} checked` };
  }
  if (!requestedBoards.length) return null;
  const boards = new Map();
  let done = 0;
  let total = 0;
  let counted = 0;
  for (const key of requestedBoards) {
    const reply = replies.get(key);
    const count = reply?.count;
    if (reply?.status === "replied") done++;
    if (count !== undefined) {
      total += count;
      counted++;
    }
    const status = count !== undefined ? `${count} ${count === 1 ? "offer" : "offers"}`
      : reply?.status === "replied" ? "Replied"
      : reply?.status === "skipped" ? "Skipped"
      : reply?.status === "error" ? "No reply"
      : state.activeCommunities.has(key) ? "Checking…" : "Waiting";
    boards.set(key, { label: status, received: reply?.status === "replied", issue: reply?.status === "skipped" || reply?.status === "error", count });
  }
  const awaiting = requestedBoards.filter(key => !replies.has(key));
  const action = awaiting.length === 1 && state.activeCommunities.has(awaiting[0])
    ? `Waiting for ${COMMUNITY_META[awaiting[0]].shortName}…`
    : !awaiting.length ? "Finishing search…" : "Checking boards…";
  const listings = counted && counted === done ? `${total} ${total === 1 ? "listing" : "listings"}` : "";
  const story = done
    ? `${done} of ${boards.size} ${boards.size === 1 ? "board" : "boards"} replied${listings ? ` with ${listings}` : ""}.`
    : "Kula is looking for a chain of trades between your neighbors.";
  return { boards, action, story, metric: `${done}/${boards.size} replied${listings ? " · " + listings : ""}` };
}

export function routeChange(previous, state) {
  const ring = state.lastRingResult?.candidateRing;
  if (!previous || !ring || state.stage !== "gaps" ||
      !previous.some(m => m.status === "declined" && state.excludedIds.has(m.listingId))) return "";
  const added = ring.nodes.filter(n => !previous.some(m => m.listingId === n.id));
  if (!added.length) return "";
  const names = new Intl.ListFormat("en").format(added.map(n => n.member));
  const changed = state.lastRingResult.gaps.find(g => {
    const i = previous.findIndex(m => m.listingId === g.fromId);
    return i >= 0 && previous[(i + 1) % previous.length].listingId !== g.toId;
  });
  const detail = changed
    ? ` ${state.memberNameForId(changed.fromId)} → ${state.memberNameForId(changed.toId)} needs a fresh check.`
    : "";
  return `${names} ${added.length === 1 ? "joins" : "join"} this route.${detail}`;
}
