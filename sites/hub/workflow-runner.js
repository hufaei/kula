import { COMMUNITY_KEYS, COMMUNITY_META, isValidCategoryTag } from "./lib/catalog.js";
import { effectiveModel } from "./runtime/model.js";
import { HubState } from "./hub-state.js";

const LIST_REQUEST = "List your open offers.";
const MATCH = "website_find_rings";

// Only a button can supply an intent. Free text and ordinary chat use the
// standard runner. A check must still describe exactly the user's pending pair.
export function canRunStructuredTurn(state, intent) {
  if (state.activeProposal || !["search", "checks"].includes(intent?.kind)) return false;
  if (![state.youConfig.offer, state.youConfig.want].every(item => isValidCategoryTag(item.category, item.tag))) return false;
  const search = intent.kind === "search";
  const keys = search ? intent.keys : intent.gaps?.map(g => g.fromCommunity);
  if (!keys?.length || keys.length > 4 || new Set(keys).size !== keys.length ||
      !keys.every(key => COMMUNITY_KEYS.includes(key))) return false;
  if (search) {
    return !state.pendingGapChecks.size && keys.length === state.requestedBoards.length &&
      keys.every(key => state.requestedBoards.includes(key));
  }
  return keys.length === state.pendingGapChecks.size && intent.gaps.every(g => {
    const pending = state.pendingGapChecks.get(`${g.fromId}->${g.toId}`);
    const current = state.currentGap(g);
    return !!current && current.prescreen?.verdict !== "clarify" && pending?.fromCommunity === g.fromCommunity && !!g.prescreenPrompt &&
      pending.prescreenPrompt === g.prescreenPrompt && g.prescreenPrompt.length <= 140;
  });
}

// The model selects partner tools, never the payload sent to another origin.
// No history, form text, prior receipts or unrelated tools enter this request.
async function selectBoards(ctx, spec, helpers, agentSpan, boards, toolSchemas) {
  const names = boards.map(b => b.networkName);
  const tools = toolSchemas.filter(t => names.includes(t.function.name));
  const messages = [
    { role: "system", content: `You are Kula Hub's ring broker. Call each requested board once in parallel. Supply only the request field, exactly "${LIST_REQUEST}". The browser handles consent and local matching. Return only tool calls.` },
    { role: "user", content: `Ask ${names.join(", ")} for open offers.` },
  ];
  const model = effectiveModel(ctx.modelOverride, spec.llm_config?.model_name, ctx.network.config.llm_config?.model_name);
  const attempt = await helpers.runInterruptibleModelCall(ctx.turnControl, signal => ctx.llm.chat({
    model, messages, tools, origin: ctx.displayOrigin, parentSpan: agentSpan, signal,
  }));
  if (attempt.interrupted) throw new Error("Search interrupted before any boards were contacted.");
  const selected = new Set(attempt.value.toolCalls.map(tc => tc.function?.name));
  return boards.filter(board => selected.has(board.networkName));
}

// Validate progress against a temporary store. The actual Hub receives the
// complete set of replies once, in the registered match action below.
function previewReceipt(preview, feed, board, field, data, gap) {
  const { prescreensAccepted } = preview.ingestSlyData({ [field]: data });
  if (!gap && preview.receivedBoards.has(board.key)) {
    const today = preview.getToday();
    const count = preview.offersByCommunity.get(board.key).filter(item =>
      !preview.excludedIds.has(item.id) && (!item.expiresAt || String(item.expiresAt) >= today)).length;
    feed.noteWorkflowReceipt?.(board.key, { count });
  } else if (gap && prescreensAccepted) {
    const { fromId, toId } = gap;
    const status = preview.prescreens.get(`${fromId}->${toId}`)?.verdict;
    if (status) feed.noteWorkflowReceipt?.(board.key, { checks: [{ fromId, toId, status }] });
  }
}

export async function runStructuredTurn({ ctx, agent, span, chain, helpers, state, feed, intent }) {
  if (!canRunStructuredTurn(state, intent)) throw new Error("The swap changed. Review it and try again.");
  const search = intent.kind === "search";
  const spec = ctx.network.getAgentSpec(agent);
  const agentSpan = ctx.trace.start("agent", {
    parent: span, origin: ctx.displayOrigin, network: ctx.network.name, agent,
    runner: "kula-buttons", invocation: ctx.invocation, isTopFrontMan: true,
    displayAs: search ? "llm_agent" : "workflow",
  });
  try {
    const { toolByName, toolSchemas } = await helpers.buildToolTable(ctx, spec, chain, agentSpan);
    const match = toolByName.get(MATCH);
    const keys = search ? intent.keys : intent.gaps.map(g => g.fromCommunity);
    if (match?.kind !== "website") throw new Error("Local matching is unavailable. Reload Kula to try again.");
    // A missing or mismatched tool stays unanswered. Never redirect a check
    // to a different origin, or block the other boards from replying.
    const available = keys.map(key => COMMUNITY_META[key]).filter(board => {
      const entry = toolByName.get(board.networkName);
      return entry?.kind === "remote" && entry.url === board.networkUrl;
    });
    const boards = search && available.length
      ? await selectBoards(ctx, spec, helpers, agentSpan, available, toolSchemas)
      : available;
    const preview = new HubState({ storage: null, getToday: state.getToday });
    preview.youConfig = state.youConfig;
    preview.lastRingResult = state.lastRingResult;
    preview.offersByCommunity = new Map(state.offersByCommunity);
    preview.pendingGapChecks = new Map(state.pendingGapChecks);
    preview.excludedIds = new Set(state.excludedIds);
    // Each call uses the same runtime composition, consent queue and deadline.
    // An isolated private context also prevents one board supplying another
    // board's receipt or a pre-screen during a listings-only search.
    const replies = await Promise.all(boards.map(async board => {
      const name = board.networkName;
      const gap = search ? null : intent.gaps.find(g => g.fromCommunity === board.key);
      const field = `${search ? "offers" : "prescreen"}_${board.key}`;
      const call = { name, id: `${span}-${name}`, entry: toolByName.get(name),
        args: { request: gap ? gap.prescreenPrompt : LIST_REQUEST } };
      const scoped = { ...ctx, slyData: {} };
      const [result] = await helpers.executeToolCalls(scoped, [call], agentSpan, chain);
      const data = scoped.slyData[field];
      if (result.error || data == null || feed.turn.turnId !== span) return;
      previewReceipt(preview, feed, board, field, data, gap);
      return [field, data];
    }));
    if (feed.turn.turnId !== span || !canRunStructuredTurn(state, intent)) {
      throw new Error("The swap changed. Review it and try again.");
    }
    const local = { ...ctx, slyData: Object.fromEntries(replies.filter(Boolean)) };
    await helpers.executeToolCalls(local, [
      { name: MATCH, id: `${span}-match`, entry: match, args: {} },
    ], agentSpan, chain);
    ctx.trace.end(agentSpan);
  } catch (error) {
    ctx.trace.fail(agentSpan, error);
    throw error;
  }
}
