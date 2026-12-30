// Explicit opt-in only. Use from a full Kula checkout with OPENROUTER_API_KEY.
// Collect one run on the fictional fixtures. Never print credentials, model text
// or provider error bodies. No fallback to another model or a paid endpoint.
import { LlmClient } from "../../shared/runtime/llm.js";
import { runBoardChecks } from "./board-run.mjs";
import { setTimeout as wait } from "node:timers/promises";

const model = "nvidia/nemotron-3.5-lightning:free";
const baseUrl = "https://openrouter.ai/api/v1";
const key = process.env.OPENROUTER_API_KEY;
if (process.argv[2] !== "--run" || !key) {
  console.error("Opt in with --run and supply OPENROUTER_API_KEY. This sends the fictional cases to OpenRouter and consumes free quota.");
  process.exit(1);
}
const catalog = await fetch(baseUrl + "/models", { redirect: "error", signal: AbortSignal.timeout(20000) });
if (!catalog.ok) throw new Error("Cannot check the free model catalog.");
const entry = (await catalog.json()).data.find(item => item.id === model);
if (!entry || !model.endsWith(":free") || !entry.supported_parameters.includes("tools") ||
    Number(entry.pricing.prompt) !== 0 || Number(entry.pricing.completion) !== 0) {
  throw new Error("The configured free tool model is unavailable.");
}
const request = globalThis.fetch;
let calls = 0, last = 0;
// This process runs only the collector. Check the runtime's destination and
// actual model before forwarding each request, including follow-up tool turns.
globalThis.fetch = async (url, options) => {
  if (url !== baseUrl + "/chat/completions" || JSON.parse(options.body).model !== model) {
    throw new Error("Unexpected model request.");
  }
  if (calls >= 50) throw new Error("Free experiment call limit reached.");
  await wait(Math.max(0, last + 3200 - Date.now()));
  last = Date.now();
  const timeout = AbortSignal.timeout(60000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  calls++;
  const response = await request(url, { ...options, redirect: "error", signal });
  console.error("OpenRouter request", calls, "HTTP", response.status);
  return response;
};

const llm = new LlmClient({ baseUrl, apiKey: key, mock: false });
const run = await runBoardChecks({ llm, model });
console.log(JSON.stringify(run, null, 2));
