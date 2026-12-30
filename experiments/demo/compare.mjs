// Offline only. Keep the measured verdicts intact when Hub validation changes.
import assert from "node:assert/strict";
import { evaluate, readJSON } from "./semantic.mjs";

const data = file => readJSON("../../sites/hub/experiments/data/" + file + ".json");
const original = data("prior-semantic");
const current = await evaluate();
assert.deepEqual(current, data("semantic"));
assert.deepEqual(current.rows.map(({ expectedAction, ...row }) => row), original.rows);

function score(rows, results, board) {
  assert.deepEqual(results.map(r => r.id), rows.map(r => r.id));
  const count = check => results.filter((r, i) => check(r, rows[i])).length;
  const pass = r => r.verdict === "pass";
  for (const r of results) {
    assert(Number.isSafeInteger(r.elapsedMs) && r.elapsedMs >= 0);
    if (r.verdict === "unresolved") continue;
    assert(r.verified && r.readFirst && (board || ["pass", "fail"].includes(r.verdict)));
  }
  const binaryCorrect = count((r, label) => r.verdict !== "unresolved" && pass(r) === (label.expected === "pass"));
  if (board) assert.equal(binaryCorrect, board.correct);
  return {
    cases: rows.length, binaryCorrect,
    exactCorrect: board?.exactCorrect ?? null,
    unresolved: count(r => r.verdict === "unresolved"),
    falsePass: count((r, label) => pass(r) && label.expected !== "pass"),
    falseFail: count((r, label) => !pass(r) && r.verdict !== "unresolved" && label.expected === "pass"),
    blockedPasses: count(r => pass(r) && !r.hubAccepted),
    modelCalls: board ? results.reduce((n, r) => n + r.modelCalls, 0) : null,
    elapsedMs: results.reduce((n, r) => n + r.elapsedMs, 0),
    replayChanges: board?.replayChanges,
  };
}

const reports = [];
for (const [prior, file, model] of [
  ["prior-openrouter", "board-run", "nvidia/nemotron-3.5-lightning:free"],
  ["prior-gemini", "gemini-run", "models/gemini-3.8-flash"],
]) {
  const old = data(prior), run = data(file);
  assert.equal(old.model, model);
  assert.equal(run.model, model);
  for (const r of old.results) if (r.verified) assert.equal(r.responseModel, model);
  const { rows, board, contrast } = await evaluate(run);
  reports.push({ model,
    originalBefore: score(original.rows, old.results),
    originalAfter: score(rows, run.results.slice(0, rows.length), board),
    contrast: score(contrast.rows, run.results.slice(rows.length), contrast.board),
  });
}
console.log(JSON.stringify(reports, null, 2));
