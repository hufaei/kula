import { runBoardCheck } from "./board-check.js";
import { COMMUNITY_META } from "./lib/catalog.js";
import { runAgentManual } from "./runtime/runner.js";
import { matchReport } from "./site-actions.js";
import { runStructuredTurn } from "./workflow-runner.js";

// Only the button can supply this turn-local value. Neither a chat message
// nor a partner's JSON can create this key.
const buttonIntent = Symbol("Kula button");

export function runButtonTurn(engine, text, intent) {
  return engine.runTurn(text, { slyData: { [buttonIntent]: intent } });
}

async function issueReviewedProposal(ctx, agent, span, chain, helpers, state, feed, ring) {
  const name = "website_issue_proposal";
  const { toolByName } = await helpers.buildToolTable(ctx, ctx.network.getAgentSpec(agent), chain, span);
  const entry = toolByName.get(name);
  if (entry?.kind !== "website" || !ring || ring !== state.lastRingResult?.activeRing || state.activeProposal || state.proposalReview) {
    return "Review the current swap before creating an invitation.";
  }
  const snapshot = JSON.stringify(ring);
  const reviewed = {
    ...ctx, slyData: {},
    async confirmWebsiteActions(items) {
      const approved = await ctx.confirmWebsiteActions(items);
      return approved && !state.activeProposal && ring === state.lastRingResult?.activeRing
        && snapshot === JSON.stringify(ring);
    },
  };
  const review = {};
  state.proposalReview = review;
  try {
    const [call] = await helpers.executeToolCalls(reviewed, [
      { name, entry, id: "kula-create-" + span, args: {} },
    ], span, chain);
    const receipt = !call.error && JSON.parse(call.content);
    const id = review.proposal?.id;
    if (receipt?.status === "cancelled") {
      feed.noteProposal(null);
      return "No proposal was created. You can review the route again.";
    }
    if (!id || receipt?.status !== "succeeded" || !receipt.result?.ok || receipt.result.proposalId !== id
        || reviewed.slyData.proposal_id !== id || snapshot !== JSON.stringify(ring)
        || !state.publishProposal(ring, review.proposal)) {
      feed.push("The proposal could not be verified.");
      return "I couldn’t verify the new proposal. Check the current swap before trying again.";
    }
    ctx.slyData.proposal_id = id;
    feed.noteProposal(id);
    return verifiedReply(state, feed);
  } finally {
    state.proposalReview = null;
  }
}

// A model can match before its final board replies. These values live only in
// the current turn. Give the registered local read one chance to consume them
// before the turn closes. Never repeat a partner request or a proposal.
async function finishLocalMatch(ctx, agent, span, chain, helpers, state, feed) {
  const turn = feed.turn;
  if (turn.matchRejected || turn.proposalAttempted || state.activeProposal) return;
  if ([state.youConfig.offer, state.youConfig.want].some(item => item.tag === "free_text")) return;
  const lateBoard = turn.requestedBoards.some(key =>
    !state.receivedBoards.has(key) && Array.isArray(ctx.slyData[`offers_${key}`]));
  const lateCheck = turn.requestedChecks.some(g =>
    !state.prescreens.has(`${g.fromId}->${g.toId}`) && ctx.slyData[`prescreen_${g.fromCommunity}`]);
  if (!lateBoard && !lateCheck) return;
  const { toolByName } = await helpers.buildToolTable(ctx, ctx.network.getAgentSpec(agent), chain, span);
  const name = "website_find_rings";
  const entry = toolByName.get(name);
  if (entry?.kind !== "website") return;
  feed.push("Checking the latest board replies locally.");
  await helpers.executeToolCalls(ctx, [{ name, entry, id: "kula-final-match", args: {} }], span, chain);
}

function verifiedReply(state, feed) {
  const turn = feed.turn;
  if (turn.proposalAttempted) {
    return turn.proposalCreated && feed.createdProposalId === state.activeProposal?.id
      ? "Your proposal is ready. Share each invitation with its recipient so they can confirm or decline."
      : "No new proposal was created. Review the current swap before trying again.";
  }
  const { requestedChecks, requestedBoards } = turn;
  if (!turn.matchAttempted && !turn.hasBoardRequest && !requestedChecks.length && !requestedBoards.length) return;
  const messages = [];
  const missing = requestedBoards.filter(key => !state.receivedBoards.has(key));
  if (missing.length) {
    messages.push(`No update from ${missing.map(key => COMMUNITY_META[key].shortName).join(", ")}.`);
    if (missing.some(key => state.offersByCommunity.has(key))) messages.push("Earlier listings are still displayed.");
  }
  if (!turn.matchSucceeded || !state.lastRingResult) {
    messages.push(requestedChecks.length ? "I couldn’t verify the checks. Retry the open ones when you’re ready."
      : "I couldn’t verify a new match. Check the items in the form and try again.");
    return messages.join(" ");
  }
  const report = matchReport(state, requestedChecks);
  if (report.status === "incomplete" || report.status === "failed") {
    for (const [i, gap] of requestedChecks.entries()) {
      const meta = COMMUNITY_META[gap.fromCommunity];
      const status = report.checks[i].status;
      if (status === "pass") messages.push(`${meta.shortName}’s pre-screen passed. Member confirmation is pending.`);
      else if (status === "clarify") messages.push(`${meta.shortName} needs more detail.`);
      else if (status === "fail") messages.push(`${meta.shortName}’s conditions didn’t match.`);
      else if (feed.declinedOrigins.includes(new URL(meta.origin).host)) messages.push(`You skipped the ${meta.shortName} check.`);
      else if (!state.currentGap(gap)) messages.push(`${meta.shortName} returned no check for the previous route.`);
      else messages.push(`${meta.shortName}’s check is still open.`);
    }
    if (state.clarification) return [...messages, report.summary].join(" ");
    if (requestedChecks.length) return [...messages, report.status === "incomplete"
      ? "You can retry the open checks." : "You can try another route."].join(" ");
  }
  return [...messages, report.summary].join(" ");
}

// Use the runtime's runner extension point. Only the Hub's workflow summary
// comes from local evidence. The engine stores that same answer in history.
export function bindVerifiedReplies(engine, state, feed) {
  const run = engine.agentRunner || runAgentManual;
  engine.agentRunner = async (ctx, agent, prompt, span, chain, helpers) => {
    if (!ctx.isTop && agent === ctx.frontMan) {
      const board = Object.values(COMMUNITY_META).find(b =>
        b.networkName === ctx.network.name && b.origin === new URL(ctx.baseOrigin).origin);
      const pending = board && [...state.pendingGapChecks.values()].find(g => g.fromCommunity === board.key);
      if (pending || /\b(?:offer_id|want_id)\s*=|^Pre-screen /i.test(prompt)) {
        const gap = pending && state.currentGap(pending);
        if (!gap || gap.prescreen?.verdict === "clarify" || state.activeProposal || gap.prescreenPrompt !== prompt) {
          throw new Error("This board request does not match the current swap.");
        }
        return runBoardCheck({ ctx, agent, span, chain, helpers, gap });
      }
      // Unbound chat can discover offers, never attest to a swap. Limit both
      // the runtime's tool table and the private values returned to the Hub.
      if (!board) throw new Error("Unknown board.");
      const actions = ctx.manifest?.actions;
      const agentTools = (actions?.agentTools || []).filter(name => name === "list_open_offers");
      const manifest = { ...ctx.manifest, actions: { ...actions, agentTools } };
      const local = { ...ctx, manifest, slyData: {} };
      const answer = await run(local, agent, prompt, span, chain, helpers);
      const field = "offers_" + board.key;
      if (Array.isArray(local.slyData[field])) ctx.slyData[field] = local.slyData[field];
      return answer;
    }
    if (!ctx.isTop || agent !== ctx.frontMan || feed.turn.turnId !== span) {
      return run(ctx, agent, prompt, span, chain, helpers);
    }
    const intent = ctx.slyData[buttonIntent];
    delete ctx.slyData[buttonIntent];
    if (intent?.kind === "proposal") {
      return issueReviewedProposal(ctx, agent, span, chain, helpers, state, feed, intent.ring);
    }
    if (intent) {
      await runStructuredTurn({ ctx, agent, span, chain, helpers, state, feed, intent });
      return verifiedReply(state, feed) ?? "No new match was verified.";
    }
    const answer = await run(ctx, agent, prompt, span, chain, helpers);
    await finishLocalMatch(ctx, agent, span, chain, helpers, state, feed);
    return verifiedReply(state, feed) ?? answer;
  };
}
