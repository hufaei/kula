// Optional full-checkout collector. Imports and local tests make no model calls.
// Supply an authorized runtime LlmClient explicitly to collect a measurement.
import assert from "node:assert/strict";
import { Engine } from "../../shared/runtime/engine.js";
import { AgentNetwork } from "../../shared/runtime/kernel.js";
import { LlmClient } from "../../shared/runtime/llm.js";
import { COMMUNITY_META } from "../../shared/catalog.js";
import { registerCommunityActions } from "../../shared/community-actions.js";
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

  // Require a successful read, a subsequent model turn and a matching action
  // receipt. The assistant's prose alone can never score a decision.
  let readAt = -1, receipt;
  const modelCalls = () => [...engine.trace.spans.values()].filter(s => s.kind === "model_call");
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (...args) => {
    const receipts = await execute(...args);
    for (const item of receipts ?? []) {
      const { result } = item;
      if (item.status !== "succeeded" || !result.ok || result.offer_id !== test.supplier) continue;
      if (item.action.endsWith("#check_concession")) readAt = modelCalls().length;
      if (item.action.endsWith("#submit_prescreen") && result.want_id === test.recipient) {
        receipt = readAt >= 0 && modelCalls().length > readAt ? result : null;
      }
    }
    return receipts;
  };

  const originalTrace = llm.trace;
  llm.trace = engine.trace;
  const start = performance.now();
  const outcome = { id: test.id, fingerprint: test.fingerprint, verdict: "unresolved" };
  try {
    const result = await engine.runTurn(test.input.request);
    const calls = modelCalls();
    const verified = calls.length > 0 && calls.every(c => c.verifiedReal && !c.mock && c.status === "ok");
    const records = result.slyData?.["prescreen_" + community];
    const record = records?.length === 1 && records[0];
    if (!verified || !receipt || !record || record.community !== community ||
        record.offer_id !== receipt.offer_id || record.want_id !== receipt.want_id ||
        record.verdict !== receipt.verdict || (record.clause_id ?? "") !== receipt.clause_id) return outcome;
    const { offer_id, want_id, verdict, clause_id } = record;
    const { activeRing, failedGaps } = test.search([record]);
    // Keep the board's actual verdict even when a separate Hub guard blocks it.
    return Object.assign(outcome, {
      verified, responseModel: [...new Set(calls.map(c => c.respModel))].join(", "),
      readFirst: true, offer_id, want_id, verdict, clause_id,
      hubAccepted: verdict === "pass" ? !!activeRing : failedGaps.length === 1,
    });
  } catch {
    // No provider text, private terms, logs or error bodies leave the runtime.
    return outcome;
  } finally {
    llm.trace = originalTrace;
    outcome.elapsedMs = Math.round(performance.now() - start);
  }
}

export async function runBoardChecks({ llm, model }) {
  assert(llm instanceof LlmClient && !llm.mock, "Supply a real Kula LlmClient");
  assert(typeof model === "string" && model.trim(), "Supply a model name");
  const startedAt = new Date().toISOString();
  const results = [];
  for (const label of readJSON("./semantic-cases.json")) {
    const test = await buildCase(label);
    results.push(await collect(test, llm, model));
  }
  return { source: "kula-board-runtime", model, startedAt, results };
}
