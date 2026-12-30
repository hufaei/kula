// Explicit, single-provider opt-in. Credentials never appear in the export.
// This CLI runs in its own process, with an exact model and destination guard.
import { setTimeout as wait } from "node:timers/promises";
import { LlmClient } from "../../shared/runtime/llm.js";
import { runBoardChecks } from "./board-run.mjs";
import { readJSON } from "./semantic.mjs";

const provider = process.argv[3];
if (process.argv[2] !== "--run" || !["gemini", "openrouter"].includes(provider)) {
  console.error("Choose --run openrouter or --run gemini. This sends fictional cases to the chosen provider and uses its quota.");
  process.exit(1);
}
const google = provider === "gemini";
const key = google ? process.env.GEMINI_API_KEY : process.env.OPENROUTER_API_KEY;
if (!key) throw new Error("Set the selected provider’s key in the environment.");
const model = google ? "models/gemini-3.8-flash" : "nvidia/nemotron-3.5-lightning:free";
const baseUrl = google ? "https://generativelanguage.googleapis.com/v1beta/openai" : "https://openrouter.ai/api/v1";
const request = globalThis.fetch;
if (!google) {
  const catalog = await request(baseUrl + "/models", { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!catalog.ok) throw new Error("Cannot check the free model catalog.");
  const entry = (await catalog.json()).data.find(item => item.id === model);
  if (!entry || !model.endsWith(":free") || !entry.supported_parameters.includes("tools") ||
      Number(entry.pricing.prompt) !== 0 || Number(entry.pricing.completion) !== 0) {
    throw new Error("The configured free tool model is unavailable.");
  }
}

const limit = 2 * readJSON("./semantic-cases.json").length;
let calls = 0, last = 0;
globalThis.fetch = async (url, options) => {
  if (url !== baseUrl + "/chat/completions" || JSON.parse(options.body).model !== model ||
      calls >= limit) throw new Error("Unexpected model request.");
  if (!google) await wait(Math.max(0, last + 3200 - Date.now()));
  last = Date.now();
  const timeout = AbortSignal.timeout(60000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  calls++;
  return request(url, { ...options, redirect: "error", signal });
};

const llm = new LlmClient({ baseUrl, apiKey: key, mock: false });
const run = await runBoardChecks({ llm, model, progress(row) {
  console.error(row.id, row.modelCalls, row.verdict, row.reason || "-", row.elapsedMs);
} });
console.log(JSON.stringify(run, null, 2));
