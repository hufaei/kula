import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { registerCommunityActions } from "../shared/community-actions.js";
import { ActionRegistry } from "../shared/runtime/actions.js";
import { AgentNetwork } from "../shared/runtime/kernel.js";
import { buildToolTable, executeToolCalls } from "../shared/runtime/runner.js";
import { TraceBus } from "../shared/runtime/trace.js";
import { runInterruptibleModelCall } from "../shared/runtime/turn-control.js";
import { runBoardCheck } from "../sites/hub/board-check.js";

const read = name => JSON.parse(readFileSync(new URL("../sites/fixit/" + name, import.meta.url)));
const gap = {
  fromId: "fixit-01", toId: "riverside-01", fromCommunity: "fixit",
  prescreenPrompt: "Pre-screen offer_id=fixit-01 want_id=riverside-01: stereo amplifier, hum",
};
const pass = { verdict: "pass", clause_id: "c1" };
const decision = args => ({ toolCalls: [{ function: {
  name: "website_submit_prescreen", arguments: JSON.stringify(args),
} }] });

function setup(...responses) {
  const network = new AgentNetwork(read("fixit_swap_desk.network.json"), "fixit_swap_desk");
  const base = "https://kula-fixit-cafe.pages.dev/";
  const actions = new ActionRegistry();
  registerCommunityActions({ register: def => actions.register({ base, network: network.name }, def) }, {
    availability: "bridge", callerOrigins: ["*"], community: "fixit",
    loadListings: async () => read("listings.json"), getToday: () => "2026-12-28",
  });
  const requests = [], trace = new TraceBus();
  const ctx = {
    network, actions, trace, baseOrigin: base, displayOrigin: new URL(base).host,
    isTop: false, manifest: read("agent-manifest.json"), slyData: {}, modelOverride: "fixture",
    history: [{ role: "user", content: "private history" }],
    llm: { async chat(input) {
      requests.push(structuredClone(input));
      const response = responses.shift();
      if (response instanceof Error) throw response;
      trace.end(trace.start("model_call", { parent: input.parentSpan }),
        { verifiedReal: true, respModel: "fixture", ...response?.traceFields });
      return response;
    } },
  };
  const helpers = { buildToolTable, executeToolCalls, runInterruptibleModelCall };
  const run = () => runBoardCheck({ ctx, agent: "swap_desk", span: "remote", chain: [], helpers, gap });
  const calls = () => trace.events.filter(e => e.phase === "start" && e.kind === "tool");
  const issues = kind => trace.events.filter(e => e.kind === kind).map(e => e.code);
  return { ctx, run, requests, calls, issues };
}

it("reads the offer, asks for one evidence-based decision without listing IDs and submits only the bound pair", async () => {
  const { run, ctx, requests, calls } = setup(decision(pass));
  assert.match(await run(), /pass/);
  assert.equal(requests.length, 1);
  const [{ messages, tools, model }] = requests;
  assert.equal(model, "fixture");
  assert.doesNotMatch(JSON.stringify(requests), /fixit-01|riverside-01|want_id|offer_id|private history|@Sam/);
  assert(messages[0].content.includes(ctx.network.config.commondefs.replacement_strings.check_criteria.trim()));
  const evidence = JSON.parse(messages[1].content);
  assert.equal(evidence.request, "stereo amplifier, hum");
  assert.deepEqual(evidence.concessions, read("listings.json").listings[0].concessions);
  assert.equal(tools.length, 1);
  assert.deepEqual(Object.keys(tools[0].function.parameters.properties).sort(), ["clause_id", "terms", "verdict"]);
  assert.deepEqual(calls().map(c => c.args), [{ offer_id: gap.fromId }, { ...pass, offer_id: gap.fromId, want_id: gap.toId }]);
  assert.equal(ctx.slyData.prescreen_fixit[0].terms, evidence.concessions[0].text);
});

for (const verdict of ["fail", "clarify"]) {
  it(`allows one correction without echoing invented IDs and preserves a ${verdict} decision`, async () => {
    const { run, ctx, requests, calls, issues } = setup(
      decision({ ...pass, want_id: "wrong-person" }), decision({ verdict, clause_id: "", terms: "Check the switch." }));
    await run();
    assert.deepEqual(issues("kula_check_correction"), ["invalid_decision"]);
    assert.equal(requests.length, 2);
    assert.doesNotMatch(JSON.stringify(requests), /wrong-person/);
    assert.equal(calls().length, 2);
    assert.equal(ctx.slyData.prescreen_fixit[0].verdict, verdict);
  });
}

it("never guesses a verdict or submits malformed input, even after correction", async () => {
  for (const response of [
    decision({ ...pass, clause_id: "unknown" }), decision({ ...pass, terms: "" }),
    decision({ ...pass, offer_id: gap.fromId }), decision({ verdict: "fail", clause_id: "", terms: " " }),
    decision({ verdict: "fail", clause_id: "", terms: "offer_id=wrong" }),
    decision({ verdict: "clarify", clause_id: "", terms: "x".repeat(201) }),
    { toolCalls: [...decision(pass).toolCalls, ...decision(pass).toolCalls] }, { toolCalls: [], content: "Passed" },
  ]) {
    const { run, calls, requests, issues } = setup(response, response, decision(pass));
    await assert.rejects(run, /could not be verified/);
    assert.deepEqual(issues("kula_check_issue"), ["invalid_decision"]);
    assert.equal(requests.length, 2);
    assert.equal(calls().length, 1);
  }
});

it("requires the runtime to verify the responding model before submission", async () => {
  for (const traceFields of [{ verifiedReal: false, respModel: null }, { mock: true }, { respModel: "" }]) {
    const { run, requests, calls, ctx } = setup({ ...decision(pass), traceFields });
    await assert.rejects(run, /could not be verified/);
    assert.equal(requests.length, 1);
    assert.equal(calls().length, 1);
    assert.deepEqual(ctx.slyData, {});
  }
});

it("never retries or submits a truncated response even when a tool call looks complete", async () => {
  for (const finishReason of [null, "length", "content_filter"]) {
    const { run, requests, calls, issues } = setup({ ...decision(pass), finishReason });
    await assert.rejects(run, /could not be verified/);
    assert.deepEqual(issues("kula_check_issue"), ["model"]);
    assert.equal(requests.length, 1);
    assert.equal(calls().length, 1);
  }
});

it("stops on missing criteria, stale evidence, transport errors and conflicting or unknown receipts", async () => {
  for (const issue of ["criteria", "stale", "model", "unknown", "wrong_pair", "changed_terms", "duplicate"]) {
    const { run, ctx, requests, calls, issues } = setup(issue === "model" ? new Error("private detail") : decision(pass));
    if (issue === "criteria") delete ctx.network.config.commondefs.replacement_strings.check_criteria;
    const execute = ctx.actions.execute.bind(ctx.actions);
    ctx.actions.execute = async (...args) => {
      const [r] = await execute(...args);
      if (r.action.endsWith("#check_concession")) {
        if (issue === "stale") r.result.offer_id = "other";
      } else {
        if (issue === "unknown") r.status = "unknown";
        if (issue === "wrong_pair") r.result.want_id = "other";
        if (issue === "changed_terms") r.slyData.prescreen_fixit[0].terms = "changed";
        if (issue === "duplicate") r.slyData.prescreen_fixit.push(r.slyData.prescreen_fixit[0]);
      }
      return [r];
    };
    await assert.rejects(run, { message: "The board check could not be verified." });
    const code = ({ criteria: "unavailable", stale: "concession", model: "model" })[issue] ?? "receipt";
    assert.deepEqual(issues("kula_check_issue"), [code]);
    assert.deepEqual(issues("kula_check_correction"), []);
    assert.equal(requests.length, ["criteria", "stale"].includes(issue) ? 0 : 1);
    assert.equal(calls().length, issue === "criteria" ? 0 : code === "receipt" ? 2 : 1);
    assert.deepEqual(ctx.slyData, {});
  }
});
