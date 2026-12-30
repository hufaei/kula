import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCase, evaluate, readJSON } from "../experiments/demo/semantic.mjs";
import { runBoardChecks } from "../experiments/demo/board-run.mjs";
import { createCommunityHandlers } from "../shared/community-actions.js";
import { LlmClient } from "../shared/runtime/llm.js";

const data = new URL("../sites/hub/experiments/data/", import.meta.url);
const labels = readJSON("./semantic-cases.json");

it("reproduces the offline report and preserves the original ten binary comparisons", async () => {
  const report = await evaluate();
  assert.equal(JSON.stringify(report, null, 2) + "\n", readFileSync(new URL("semantic.json", data), "utf8"));
  assert.deepEqual(report.tagOnly, { correct: 6, falsePass: 2, falseFail: 2, unresolved: 0 });
  assert.deepEqual(report.rules, { correct: 9, falsePass: 1, falseFail: 0, unresolved: 0 });
  assert(!report.board && !report.contrast.board);
  const original = readJSON(new URL("prior-semantic.json", data));
  assert.deepEqual(report.rows.map(({ expectedAction, ...row }) => row), original.rows);
  assert.equal(report.rows[4].expectedAction, "clarify");
  assert.deepEqual(report.contrast.tagOnly, { correct: 5, falsePass: 2, falseFail: 1, unresolved: 0 });
  assert.deepEqual(report.contrast.rules, { correct: 4, falsePass: 3, falseFail: 1, unresolved: 0 });
  assert.equal(new Set(labels.map(r => r.id)).size, 18);
  for (const { request, expected, expectedAction, reason } of [...report.rows, ...report.contrast.rows]) {
    assert(request.length <= 140 && reason.length && ["pass", "fail"].includes(expected));
    assert(expectedAction === expected || (expected === "fail" && expectedAction === "clarify"));
  }
});

it("varies only public clauses in each pair and uses the same local listing for reads, submissions and Hub checks", async () => {
  const before = await buildCase(labels[6]);
  for (let i = 10; i < labels.length; i += 2) {
    const a = await buildCase(labels[i]);
    const b = await buildCase(labels[i + 1]);
    assert.equal(a.input.request, b.input.request);
    assert.notEqual(a.fingerprint, b.fingerprint);
    for (const [test, label] of [[a, labels[i]], [b, labels[i + 1]]]) {
      const board = createCommunityHandlers(test.options);
      const offer_id = test.supplier;
      assert.deepEqual(test.input.terms.concessions, [{ id: "c1", text: label.clause }]);
      assert.deepEqual(await board.checkConcession({ offer_id }), test.input.terms);
      const result = await board.submitPrescreen({ offer_id, want_id: test.recipient, verdict: "pass", clause_id: "c1" });
      const [record] = result.sly_data[board.prescreenKey];
      assert.equal(record.clause_text, label.clause);
      if (label.expected === "pass") {
        assert(test.search([record]).activeRing);
        assert(!test.search([{ ...record, clause_text: "Stale terms" }]).activeRing);
      }
    }
  }
  assert.deepEqual((await buildCase(labels[6])).input, before.input);
});

// Isolated test double. No network methods are called and no receipts are saved.
class TestClient extends LlmClient {
  constructor() {
    super({ baseUrl: "https://example.invalid" });
    this.requests = [];
  }
  async chat({ messages, model, tools, parentSpan }) {
    if (this.trace !== this.lastTrace) {
      this.lastTrace = this.trace;
      this.requests.push({ messages: structuredClone(messages), model, tools });
    }
    const n = this.requests.length;
    const span = this.trace.start("model_call", { parent: parentSpan });
    if (n === 4) throw new Error("Private provider error");
    this.trace.end(span, { mock: n === 7, verifiedReal: n !== 7, respModel: model });
    if (n === 3) return { content: "A pass without receipts", toolCalls: [] };
    const verdict = n === 6 ? "fail" : [5, 13, 14, 15].includes(n) ? "clarify" : "pass";
    const args = verdict === "pass" ? { verdict, clause_id: "c1" } : { verdict, clause_id: "", terms: "Private reason" };
    return { content: "Private message", toolCalls: [{ type: "function", function: {
      name: "website_submit_prescreen", arguments: JSON.stringify(args),
    } }] };
  }
}

it("exposes only public evidence, checks receipt provenance and scores clarification separately from unresolved", async () => {
  const llm = new TestClient();
  const model = "test/only";
  const run = await runBoardChecks({ llm, model });
  assert.equal(llm.requests.length, labels.length);
  const offline = await evaluate();
  const rows = [...offline.rows, ...offline.contrast.rows];
  llm.requests.forEach(({ messages, model: requested, tools }, i) => {
    assert.equal(requested, model);
    const { request, terms: { offer_tag, capability, handoff, concessions } } = rows[i];
    assert.deepEqual(JSON.parse(messages[1].content), {
      request: request.split(": ")[1], offer_tag, capability, handoff, concessions,
    });
    assert.deepEqual(tools.map(t => t.function.name), ["website_submit_prescreen"]);
    const sent = JSON.stringify({ messages, tools });
    assert(!sent.includes(rows[i].reason) && !sent.includes(rows[i].id));
    assert.doesNotMatch(sent, /offer_id|want_id/);
  });
  assert.doesNotMatch(JSON.stringify(run), /Private|example.invalid|offer_tag/);
  assert.deepEqual(run.results.slice(0, 7).map(r => r.verdict),
    ["pass", "pass", "unresolved", "unresolved", "clarify", "fail", "unresolved"]);
  assert.deepEqual(run.results.slice(0, 2).map(r => r.hubAccepted), [true, false]);
  assert.equal(run.results[2].modelCalls, 2);
  assert.equal(run.results[2].submissions, 0);
  assert.equal(run.results[6].submissions, 0);
  const report = await evaluate(run);
  assert.equal(report.board.unresolved, 3);
  assert.equal(report.board.falsePass, 3);
  assert.equal(report.board.correct, 4);
  assert.equal(report.board.exactCorrect, 4);
  assert.equal(report.board.clarified, 1);
  assert.equal(report.contrast.board.correct, 4);
  assert.equal(report.contrast.board.exactCorrect, 3);
  assert.equal(report.contrast.board.clarified, 3);
  assert.equal(report.contrast.board.falseFail, 1);
  const broken = (index, changes) => {
    const copy = structuredClone(run);
    Object.assign(copy.results[index], changes);
    return evaluate(copy);
  };
  await assert.rejects(broken(0, { verified: false }), /Unverified/);
  await assert.rejects(broken(0, { responseModel: "other" }), /Wrong model/);
  await assert.rejects(broken(0, { submissions: 0 }), /Missing/);
  await assert.rejects(broken(0, { fingerprint: "changed" }), /Stale/);
  await assert.rejects(broken(0, { clause_id: "c999" }), /Unknown/);
  await assert.rejects(broken(0, { want_id: "wrong" }));
  const altered = await broken(1, { hubAccepted: true });
  assert(altered.board.replayChanges.some(r => r.id === "drill-gearbox" && r.hubAccepted && !r.replayAccepted));
  await assert.rejects(broken(1, run.results[0]), /duplicate/);
  await assert.rejects(broken(4, { clause_id: "c1" }));
  await assert.rejects(evaluate({ ...run, protocol: "old" }), /protocol/);
  await assert.rejects(evaluate({ ...run, results: run.results.slice(1) }), /every case/);
});

it("scores every row of both saved runs before Hub vetoes, including unresolved checks", async () => {
  for (const file of ["board-run.json", "gemini-run.json"]) {
    const report = await evaluate(readJSON(new URL(file, data)));
    for (const { board, rows, cases } of [report, report.contrast]) {
      assert.equal(board.correct + board.falsePass + board.falseFail + board.unresolved, cases);
      assert.equal(board.blockedPasses, rows.filter(r => r.board === "pass" && !r.hubAccepted).length);
    }
  }
});

it("reproduces both measured runs and keeps the later public-meetup veto separate", () => {
  const output = execFileSync(process.execPath, [fileURLToPath(new URL("../experiments/demo/compare.mjs", import.meta.url))], { encoding: "utf8" });
  assert.equal(output, readFileSync(new URL("comparison.json", data), "utf8"));
  const [nemotron, gemini] = JSON.parse(output);
  assert.deepEqual(nemotron.contrast.replayChanges, [{ id: "porch-sunday", hubAccepted: true, replayAccepted: false }]);
  assert.deepEqual(gemini.contrast.replayChanges, []);
});
