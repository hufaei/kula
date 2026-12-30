// Two offline comparisons. No model requests or participant decisions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCase, evaluate, readJSON } from "./semantic.mjs";
import { declineQueries } from "../../sites/hub/experiments/queries.js";

const root = "../../sites/hub/experiments/data/";
const csv = file => readFileSync(new URL(root + file, import.meta.url), "utf8");
const declines = declineQueries(csv("one-decline.csv"));
const pair = (offer, want) => JSON.stringify([offer, want]);
const byPair = new Map(declines.map(row => [pair(row.offer, row.want), row]));
assert.equal(byPair.size, declines.length);

// Count each offer/want pair once, even if several invitees could decline.
const resilience = { addedQueries: 0, all: 0, some: 0, none: 0 };
for (const line of csv("coverage.csv").trimEnd().split(/\r?\n/).slice(1)) {
  const fields = [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map(m => m[1].replaceAll('""', '"'));
  assert.equal(fields.length, 11);
  const [offer, want, , single, combined] = fields;
  if (combined !== "1") continue;
  const key = pair(offer, want);
  const row = byPair.get(key);
  assert(row && row.initial.join(" -> ") === fields[7]);
  byPair.delete(key);
  if (single !== "0") continue;
  const kept = row.cases.filter(c => c.status === "exact").length;
  resilience.addedQueries++;
  resilience[kept === 0 ? "none" : kept === row.cases.length ? "all" : "some"]++;
}
assert.equal(byPair.size, 0);

// Apply the current Hub to every pass, including the keyword baseline.
// Each fixture has exactly one published clause. Preserve unresolved calls.
const labels = readJSON("./semantic-cases.json");
const runs = ["board-run", "gemini-run"].map(name => readJSON(root + name + ".json"));
const evaluations = await Promise.all(runs.map(async run => {
  const { rows, contrast } = await evaluate(run);
  return [...rows, ...contrast.rows];
}));
const checks = [];
for (const [i, label] of labels.entries()) {
  const test = await buildCase(label);
  const row = evaluations[0][i];
  assert.equal(row.id, label.id);
  assert.equal(row.terms.concessions.length, 1);
  const [clause] = row.terms.concessions;
  function replay(verdict, record) {
    if (verdict === "unresolved") return verdict;
    return verdict === "pass" && test.search([record]).activeRing ? "pass" : "hold";
  }
  const keyword = replay(row.rules, {
    verdict: "pass", offer_id: test.supplier, want_id: test.recipient,
    clause_id: clause.id, clause_text: clause.text, capability: row.terms.capability,
  });
  const [nemotron, gemini] = runs.map((run, k) => replay(evaluations[k][i].board, run.results[i]));
  checks.push({ case: i + 1, id: row.id, expected: row.expected === "pass" ? "pass" : "hold", keyword, nemotron, gemini });
}
const scores = Object.fromEntries(["keyword", "nemotron", "gemini"].map(method => [method, {
  correct: checks.filter(c => c[method] === c.expected).length,
  falsePass: checks.filter(c => c[method] === "pass" && c.expected === "hold").length,
  missed: checks.filter(c => c[method] === "hold" && c.expected === "pass").length,
  unresolved: checks.filter(c => c[method] === "unresolved").length,
}]));
console.log(JSON.stringify({ resilience, binaryAfterHub: { scores, checks } }, null, 2));
