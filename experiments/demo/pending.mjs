// Offline replay on the first candidate only. Never substitute another route
// after a veto, and never infer a label or a verdict from a related case.
import assert from "node:assert/strict";
import { all, items, asOf } from "./catalog.mjs";
import { evaluate, readJSON } from "./semantic.mjs";
import { createCommunityHandlers } from "../../shared/community-actions.js";
import { makeYouListing, findRings } from "../../shared/ring-engine.js";
import { buildProposal } from "../../shared/proposal.js";

const key = ({ request, terms, wantTag }) => JSON.stringify([request, terms, wantTag]);
const runs = ["board-run", "gemini-run"].map(name =>
  readJSON("../../sites/hub/experiments/data/" + name + ".json"));
const fixtures = new Map();
for (const run of runs) {
  const { rows, contrast } = await evaluate(run);
  [...rows, ...contrast.rows].forEach((row, i) => {
    const input = key(row);
    if (!fixtures.has(input)) fixtures.set(input, { row, observations: [] });
    const fixture = fixtures.get(input);
    assert.equal(fixture.row.id, row.id, "Duplicate test input");
    fixture.observations.push(run.results[i]);
  });
}

const questions = new Map();
const rows = [];
const unscored = [];
let oneCheck = 0, twoChecks = 0;
for (const offer of items) for (const want of items) {
  if (offer === want) continue;
  const youListing = makeYouListing({ offer, want, rules: { publicSpotOnly: true } });
  const search = prescreens => findRings({ youListing, communityListings: all, today: asOf, prescreens });
  const { activeRing, candidateRing, gaps } = search([]);
  if (activeRing || !candidateRing) continue;
  assert([1, 2].includes(gaps.length));
  if (gaps.length === 1) oneCheck++;
  else twoChecks++;

  const inputs = [];
  for (const gap of gaps) {
    const community = gap.fromCommunity;
    const handlers = createCommunityHandlers({ community, getToday: () => asOf,
      loadListings: async () => ({ community, listings: all.filter(l => l.community === community) }) });
    const terms = await handlers.checkConcession({ offer_id: gap.fromId });
    assert(terms.ok);
    const wantTag = candidateRing.nodes.find(n => n.id === gap.toId).want.tag;
    const input = { request: gap.prescreenPrompt, terms, wantTag };
    const id = key(input);
    if (!questions.has(id)) questions.set(id, { ...input, occurrences: 0 });
    questions.get(id).occurrences++;
    inputs.push(id);
  }
  const checks = inputs.map(id => fixtures.get(id));
  if (!checks.every(Boolean)) {
    unscored.push({ offer: offer.tag, want: want.tag, route: candidateRing.nodes.map(n => n.id), inputs });
    continue;
  }

  const route = candidateRing.nodes.map(node => node.id);
  const ready = column => checks.every(c => c.row[column] === "pass");
  const models = [];
  for (const [i, run] of runs.entries()) {
    const records = checks.map(c => c.observations[i]);
    const passed = records.every(r => r.verdict === "pass");
    const unresolved = records.some(r => r.verdict === "unresolved");
    const cycle = passed && search(records).rings.find(r =>
      r.nodes.length === route.length && r.nodes.every((n, j) => n.id === route[j]));
    const result = { model: run.model, passed, unresolved, hubReady: !!cycle };
    if (cycle) {
      const { meetingPlace, meetingTime, serviceTime } = await buildProposal({ cycle, id: "offline", createdAt: 0 });
      result.proposal = { meetingPlace, meetingTime, serviceTime };
    }
    models.push(result);
  }
  rows.push({ offer: offer.tag, want: want.tag, route, cases: checks.map(c => c.row.id),
    expectedReady: ready("expected"), tagOnly: ready("tagOnly"), rules: ready("rules"), models });
}

function score(ready) {
  return {
    correctPasses: rows.filter(row => row.expectedReady && ready(row)).length,
    falsePasses: rows.filter(row => !row.expectedReady && ready(row)).length,
  };
}
// Plan only. Start with the two most frequent new pairs, then fill the
// ten-input budget with frequent single checks. Break ties by catalog order.
// The batch must cover a whole route without borrowing earlier verdicts.
function frequent(size) {
  const counts = new Map();
  for (const { inputs: ids } of unscored) {
    if (ids.length !== size || ids.some(id => fixtures.has(id))) continue;
    const key = JSON.stringify(ids);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a)).map(s => JSON.parse(s));
}
const pilot = [...new Set([...frequent(2).slice(0, 2).flat(), ...frequent(1).flat()])].slice(0, 10);
const pilotRoutes = unscored.filter(row => row.inputs.every(id => pilot.includes(id))).map(row =>
  ({ ...row, inputs: row.inputs.map(id => pilot.indexOf(id) + 1) }));
const plan = { newInputs: pilot.length,
  singleCheckRoutes: pilotRoutes.filter(row => row.inputs.length === 1).length,
  twoCheckRoutes: pilotRoutes.filter(row => row.inputs.length === 2).length };

const queries = oneCheck + twoChecks;
const report = { asOf, queries, oneCheck, twoChecks, checks: oneCheck + 2 * twoChecks,
  distinctInputs: questions.size, knownInputs: [...questions.keys()].filter(id => fixtures.has(id)).length,
  covered: rows.length, unscored: queries - rows.length, casesUsed: [...new Set(rows.flatMap(r => r.cases))],
  expectedReady: rows.filter(r => r.expectedReady).length, tagOnly: score(r => r.tagOnly),
  rules: score(r => r.rules), models: runs.map(({ model }, i) => ({ model,
    unresolved: rows.filter(r => r.models[i].unresolved).length,
    board: score(r => r.models[i].passed), hub: score(r => r.models[i].hubReady) })), rows, proposedPilot: plan };
const output = process.argv.includes("--pilot")
  ? { asOf, status: "unmeasured", questions: pilot.map((id, i) => ({ id: i + 1, ...questions.get(id) })), routes: pilotRoutes }
  : process.argv.includes("--questions") ? [...questions.values()] : report;
console.log(JSON.stringify(output, null, 2));
