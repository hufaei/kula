import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluate, readJSON } from "../experiments/demo/semantic.mjs";
import { runBoardChecks } from "../experiments/demo/board-run.mjs";
import { LlmClient } from "../shared/runtime/llm.js";

const data = new URL("../sites/hub/experiments/data/", import.meta.url);
const labels = readJSON("./semantic-cases.json");

it("reproduces all labeled checks and sends distinct facts for identical drill tags", async () => {
  const report = await evaluate();
  assert.equal(JSON.stringify(report, null, 2) + "\n", readFileSync(new URL("semantic.json", data), "utf8"));
  assert.deepEqual(report.tagOnly, { correct: 6, falsePass: 2, falseFail: 2, unresolved: 0 });
  assert.deepEqual(report.rules, { correct: 9, falsePass: 1, falseFail: 0, unresolved: 0 });
  assert(!report.board);
  assert.equal(new Set(report.rows.map(r => r.id)).size, 10);
  const [electrical, mechanical] = report.rows;
  assert.deepEqual(electrical.terms, mechanical.terms);
  assert.equal(electrical.wantTag, mechanical.wantTag);
  assert.match(electrical.request, /trigger/);
  assert.match(mechanical.request, /gearbox/);
  assert.deepEqual([electrical.expected, mechanical.expected], ["pass", "fail"]);
  for (const { request, expected, reason } of report.rows) {
    assert(request.length <= 140 && reason.length && ["pass", "fail"].includes(expected));
  }
});

// Test double only. No network methods are called and no receipts are saved.
// The fixed "pass" exercises both accepted and vetoed submissions in the real
// runtime. A missing receipt, mock response or thrown error remains unresolved.
class TestClient extends LlmClient {
  constructor() {
    super({ baseUrl: "https://example.invalid" });
    this.requests = [];
  }
  async chat({ messages, model, tools }) {
    const text = messages.find(m => m.role === "user").content;
    const step = messages.filter(m => m.role === "tool").length;
    if (!step) this.requests.push({ text, model, tools: tools.map(t => t.function.name) });
    const span = this.trace.start("model_call");
    if (this.requests.length === 4) throw new Error("Private provider error");
    const mock = this.requests.length === 5;
    this.trace.end(span, { mock, verifiedReal: !mock, respModel: "test-double" });
    const [, offer_id, want_id] = text.match(/offer_id=([\w-]+) want_id=([\w-]+)/);
    const call = (name, args) => ({ content: "", toolCalls: [{
      id: "test-" + step, type: "function", function: { name, arguments: JSON.stringify(args) },
    }] });
    if (this.requests.length === 3) return { content: "A pass without receipts", toolCalls: [] };
    if (step === 0) return call("website_check_concession", { offer_id });
    if (step === 1) {
      const decision = this.requests.length === 6 ? { verdict: "fail", terms: "Wrong specialty", clause_id: "" }
        : { verdict: "pass", clause_id: "c1" };
      return call("website_submit_prescreen", { offer_id, want_id, ...decision });
    }
    return { content: "Private assistant message", toolCalls: [] };
  }
}

it("runs isolated real board tools, drops unverified replies and rejects stale imports", async () => {
  const llm = new TestClient();
  const model = "test/only";
  const run = await runBoardChecks({ llm, model });
  assert.equal(llm.requests.length, labels.length);
  const offline = await evaluate();
  llm.requests.forEach(({ text, model: requested, tools }, i) => {
    assert.equal(requested, model);
    assert.equal(text, offline.rows[i].request);
    assert(tools.includes("website_check_concession") && tools.includes("website_submit_prescreen"));
  });
  assert.doesNotMatch(JSON.stringify(run), /Private|Wrong specialty|example.invalid|offer_tag/);
  assert.deepEqual(run.results.slice(0, 6).map(r => r.verdict),
    ["pass", "pass", "unresolved", "unresolved", "unresolved", "fail"]);
  assert.deepEqual(run.results.slice(0, 2).map(r => r.hubAccepted), [true, false]);
  const report = await evaluate(run);
  assert.equal(report.board.unresolved, 3);
  assert.equal(report.board.falsePass, 3);
  const broken = (index, changes) => {
    const copy = structuredClone(run);
    Object.assign(copy.results[index], changes);
    return evaluate(copy);
  };
  await assert.rejects(broken(0, { verified: false }), /Unverified/);
  await assert.rejects(broken(0, { fingerprint: "changed" }), /Stale/);
  await assert.rejects(broken(0, { clause_id: "c999" }), /Unknown/);
  await assert.rejects(broken(0, { want_id: "wrong" }));
  await assert.rejects(broken(1, run.results[0]), /duplicate/);
  await assert.rejects(evaluate({ ...run, results: run.results.slice(1) }), /every case/);
});

it("scores the recorded run before Hub vetoes and shows unresolved checks separately", async () => {
  const run = JSON.parse(readFileSync(new URL("board-run.json", data)));
  const report = await evaluate(run);
  assert.equal(report.board.model, "nvidia/nemotron-3.5-lightning:free");
  assert.equal(report.board.blockedPasses, 1);
  assert.deepEqual(report.rows.filter(r => r.board === "pass" && !r.hubAccepted).map(r => r.id),
    ["fault-unspecified"]);
  assert.deepEqual(report.rows.filter(r => r.board === "unresolved").map(r => r.id),
    ["plaza", "library-steps", "steps-wrong-day"]);
  assert.deepEqual(report.rows.slice(0, 2).map(r => r.board), ["pass", "fail"]);
  const html = readFileSync(new URL("../index.html", data), "utf8");
  const options = html.split('id="case-picker"')[1].split("</select>")[0];
  assert.deepEqual([...options.matchAll(/<option value="([^"]+)"/g)].map(m => m[1]),
    report.rows.map(row => row.id));
  const table = html.split('<table id="scores">')[1].split("</table>")[0];
  const counts = [...table.matchAll(/<td>(\d+)<\/td>/g)].map(m => Number(m[1]));
  assert.deepEqual(counts, [report.tagOnly, report.rules, report.board].flatMap(
    row => [row.correct, row.falsePass, row.falseFail, row.unresolved]));
  const stale = structuredClone(run);
  stale.results[4].hubAccepted = true;
  await assert.rejects(evaluate(stale), /Hub validation changed/);
});
