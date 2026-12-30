// Offline experiment. No model, network or credentials required.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { asOf, all, items } from "./catalog.mjs";
import { COMMUNITY_META } from "../../shared/catalog.js";
import { findRings, makeYouListing } from "../../shared/ring-engine.js";
import { createCommunityHandlers } from "../../shared/community-actions.js";

export const readJSON = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const labels = readJSON("./semantic-cases.json");
const byId = id => all.find(l => l.id === id);

// Isolate one real edge in a two- or three-person route. The other legs are
// exact by construction. Only the stated need changes in each contrast pair.
export async function buildCase({ id, supplier, recipient, tag, text }) {
  const from = byId(supplier);
  const buyer = byId(recipient);
  const want = buyer?.want ?? items.find(item => item.tag === tag);
  const need = { ...want, text: text ?? want.text };
  const youListing = makeYouListing({ offer: from.want, want: buyer?.offer ?? need, rules: { publicSpotOnly: true } });
  const to = buyer ? { ...buyer, want: need } : youListing;
  const communityListings = buyer ? [from, to] : [from];
  const search = prescreens => findRings({ youListing, communityListings, today: asOf, prescreens });
  const { gaps } = search([]);
  assert.deepEqual(gaps.map(g => [g.fromId, g.toId]), [[supplier, recipient]], id);
  const request = gaps[0].prescreenPrompt;
  const community = from.community;
  const { dir, networkName } = COMMUNITY_META[community];
  const network = readJSON("../../sites/" + dir + "/" + networkName + ".network.json");
  const options = { community, getToday: () => asOf,
    loadListings: async () => ({ community, listings: all.filter(row => row.community === community) }) };
  const terms = await createCommunityHandlers(options).checkConcession({ offer_id: supplier });
  assert(terms.ok);
  const input = { request, terms, wantTag: need.tag };
  const fingerprint = createHash("sha256").update(JSON.stringify([input, network])).digest("hex");
  return { id, fingerprint, supplier, recipient, options, network, input, search };
}

// Two deliberately simple baselines. The second uses supplier specialties,
// symptom keywords and explicit library handoffs. Neither receives the labels.
function rules({ request, terms, wantTag }) {
  const offers = terms.concessions.map(c => c.text).join(" ");
  if (terms.offer_tag === wantTag) {
    const day = request.match(/\b(Saturday|Sunday)\b/i)?.[0];
    return /library/i.test(offers) && (!day || offers.toLowerCase().includes(day.toLowerCase()));
  }
  return terms.offer_tag === "soldering" && /solder/i.test(offers) &&
    /\b(trigger|switch|wiring|hum)\b/i.test(request) && !/gearbox|mechanical/i.test(request);
}

function summary(rows, key) {
  const tally = { correct: 0, falsePass: 0, falseFail: 0, unresolved: 0 };
  for (const row of rows) {
    const verdict = row[key];
    if (verdict === "unresolved") tally.unresolved++;
    else if (verdict === row.expected) tally.correct++;
    else if (verdict === "pass") tally.falsePass++;
    else tally.falseFail++;
  }
  return tally;
}

// The collector validates the actual private receipt before discarding it.
// Re-check the case, pair and published clause here. This detects stale files,
// but a local JSON export cannot authenticate the identity of its author.
function readResult(test, row) {
  assert.equal(row?.id, test.id, "Missing, duplicate or out-of-order case");
  assert.equal(row.fingerprint, test.fingerprint, "Stale board input");
  assert(Number.isSafeInteger(row.elapsedMs) && row.elapsedMs >= 0);
  if (row.verdict === "unresolved") return row.verdict;
  assert(row.verified === true && row.responseModel && row.readFirst === true, "Unverified board reply");
  assert.equal(typeof row.hubAccepted, "boolean");
  assert.equal(row.offer_id, test.supplier);
  assert.equal(row.want_id, test.recipient);
  if (row.verdict === "fail") {
    assert.equal(row.clause_id, null);
  } else {
    assert.equal(row.verdict, "pass");
    assert(test.input.terms.concessions.some(c => c.id === row.clause_id), "Unknown clause");
    assert.equal(row.hubAccepted, !!test.search([row]).activeRing, "Hub validation changed");
  }
  return row.verdict;
}

export async function evaluate(run) {
  if (run !== undefined) {
    assert(run?.source === "kula-board-runtime" && run.model && Number.isFinite(Date.parse(run.startedAt)));
    assert.equal(run.results.length, labels.length, "Include every case, including unresolved cases");
  }
  const rows = [];
  for (const [i, label] of labels.entries()) {
    const test = await buildCase(label);
    const { id, input } = test;
    const { expected, reason } = label;
    const row = { id, ...input, expected, reason,
      tagOnly: input.terms.offer_tag === input.wantTag ? "pass" : "fail",
      rules: rules(input) ? "pass" : "fail" };
    if (run) {
      const outcome = run.results[i];
      row.board = readResult(test, outcome);
      row.hubAccepted = outcome.hubAccepted ?? null;
      row.elapsedMs = outcome.elapsedMs;
    }
    rows.push(row);
  }
  const result = { cases: rows.length, tagOnly: summary(rows, "tagOnly"), rules: summary(rows, "rules") };
  if (run) result.board = {
    model: run.model, startedAt: run.startedAt, ...summary(rows, "board"),
    blockedPasses: rows.filter(row => row.board === "pass" && !row.hubAccepted).length,
  };
  return { ...result, rows };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  const report = await evaluate(file ? JSON.parse(readFileSync(file)) : undefined);
  console.log(JSON.stringify(report, null, 2));
}
