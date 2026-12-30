// Full-checkout collector. Run the product's board workflow on isolated fixtures.
// The caller opts into a provider separately. No provider text is exported.
import assert from "node:assert/strict";
import { Engine } from "../../shared/runtime/engine.js";
import { AgentNetwork } from "../../shared/runtime/kernel.js";
import { LlmClient } from "../../shared/runtime/llm.js";
import { COMMUNITY_META } from "../../shared/catalog.js";
import { registerCommunityActions } from "../../shared/community-actions.js";
import { runBoardCheck } from "../../sites/hub/board-check.js";
import { buildCase, readJSON } from "./semantic.mjs";

async function collect(test, llm, model) {
  const { community } = test.options;
  const { origin, dir, networkName } = COMMUNITY_META[community];
  const base = origin + "/";
  const engine = new Engine({ originUrl: origin, modelOverride: model });
  const network = new AgentNetwork(test.network, networkName);
  const manifest = readJSON("../../sites/" + dir + "/agent-manifest.json");
  engine.top = { base, network, manifest, llm };
  registerCommunityActions({ register(def) {
    engine.actions.register({ base, network: network.name }, def);
  } }, test.options);
  engine.agentRunner = (ctx, agent, prompt, span, chain, helpers) => {
    assert.equal(prompt, test.gap.prescreenPrompt);
    return runBoardCheck({ ctx, agent, span, chain, helpers, gap: test.gap });
  };

  const outcome = { id: test.id, fingerprint: test.fingerprint, verdict: "unresolved",
    modelCalls: 0, submissions: 0 };
  let receipt, readFirst = false, issue;
  const calls = () => [...engine.trace.spans.values()].filter(s => s.kind === "model_call");
  engine.trace.addEventListener("event", ({ detail }) => {
    if (detail.kind === "kula_check_issue") issue = detail.code;
  });
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (...args) => {
    const receipts = await execute(...args);
    for (const item of receipts || []) {
      const { result } = item;
      if (item.action.endsWith("#submit_prescreen")) outcome.submissions++;
      if (item.status !== "succeeded" || !result?.ok || result.offer_id !== test.supplier) continue;
      if (item.action.endsWith("#check_concession") && calls().length === 0) readFirst = true;
      if (item.action.endsWith("#submit_prescreen") && result.want_id === test.recipient &&
          readFirst && calls().length > 0) receipt = result;
    }
    return receipts;
  };

  const originalTrace = llm.trace;
  llm.trace = engine.trace;
  const start = performance.now();
  try {
    const result = await engine.runTurn(test.input.request);
    const turns = calls();
    const verified = turns.length >= 1 && turns.length <= 2 && turns.every(c =>
      c.verifiedReal && !c.mock && c.status === "ok" &&
      c.respModel?.replace(/^models\//, "") === model.replace(/^models\//, ""));
    const records = result.slyData?.["prescreen_" + community];
    const record = records?.length === 1 && records[0];
    if (!verified || !receipt || outcome.submissions !== 1 || !record || record.community !== community ||
        record.offer_id !== receipt.offer_id || record.want_id !== receipt.want_id ||
        record.verdict !== receipt.verdict || (record.clause_id ?? "") !== receipt.clause_id) {
      issue = verified ? "receipt" : "unverified";
      return outcome;
    }
    const { offer_id, want_id, verdict, clause_id } = record;
    const { activeRing, failedGaps, gaps } = test.search([record]);
    return Object.assign(outcome, {
      verified, responseModel: turns[0].respModel, readFirst, offer_id, want_id, verdict, clause_id,
      hubAccepted: verdict === "pass" ? !!activeRing : verdict === "fail" ? failedGaps.length === 1
        : gaps.some(g => g.prescreen?.verdict === "clarify"),
    });
  } catch {
    return outcome;
  } finally {
    llm.trace = originalTrace;
    outcome.elapsedMs = Math.round(performance.now() - start);
    outcome.modelCalls = calls().length;
    if (outcome.verdict === "unresolved") {
      const http = calls().find(c => c.httpStatus >= 400)?.httpStatus;
      outcome.reason = http ? "http_" + Number(http) : issue || "runtime";
    }
  }
}

export async function runBoardChecks({ llm, model, progress }) {
  assert(llm instanceof LlmClient && !llm.mock, "Supply a real Kula LlmClient");
  assert(typeof model === "string" && model.trim(), "Supply a model name");
  const startedAt = new Date().toISOString();
  const results = [];
  for (const label of readJSON("./semantic-cases.json")) {
    const test = await buildCase(label);
    const row = await collect(test, llm, model);
    results.push(row);
    progress?.(row);
  }
  return { source: "kula-board-runtime", protocol: "bound-check-v2", model, startedAt, results };
}
