// Zero-cost Playwright route interceptor for OpenAI-compatible SSE replies.
// Intercepts https://api.otari.ai/api/v1/** so published manifests stay untouched.
export const OTARI_ROUTE = "https://api.otari.ai/api/v1/**";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "*",
};

function formatSse(chunks) {
  return chunks.map(c => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}

function defaultDecide(body) {
  const offered = (body.tools || []).map(t => t.function?.name).filter(Boolean);
  const called = new Set();
  for (const m of body.messages || []) {
    for (const tc of m.tool_calls || []) called.add(tc.function?.name);
  }
  const partnerTools = offered.filter(n => /_swap_desk$/.test(n) && !called.has(n));
  if (partnerTools.length) {
    return {
      toolCalls: partnerTools.map(name => ({ name, args: { request: "List your open swap offers." } })),
    };
  }
  if (offered.includes("website_list_open_offers") && !called.has("website_list_open_offers")) {
    return { toolCalls: [{ name: "website_list_open_offers", args: {} }] };
  }
  if (offered.includes("website_find_rings") && !called.has("website_find_rings")) {
    return { toolCalls: [{ name: "website_find_rings", args: {} }] };
  }
  return { text: "Done." };
}

export async function attachMockLlm(context, { decide = defaultDecide, leakPattern = null } = {}) {
  const log = [];
  let seq = 0;

  await context.route(OTARI_ROUTE, async route => {
    const req = route.request();
    const method = req.method();
    const url = req.url();

    if (method === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS_HEADERS });
    }
    if (method === "GET" && url.includes("/models")) {
      return route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({ data: [{ id: "alibaba/qwen3.8-flash" }] }),
      });
    }

    const raw = req.postData() || "{}";
    let body = {};
    try { body = JSON.parse(raw); } catch {}
    const n = ++seq;
    const offered = (body.tools || []).map(t => t.function?.name).filter(Boolean);
    const decision = decide(body, n, offered) || { text: "Done." };
    const leaked = leakPattern ? leakPattern.test(raw) : false;
    log.push({
      n,
      offered,
      decision: decision.toolCalls ? decision.toolCalls.map(t => t.name) : "(text)",
      leaked,
    });

    const id = `chatcmpl-mock-${n}`;
    let chunks;
    if (decision.toolCalls?.length) {
      chunks = [
        {
          id,
          object: "chat.completion.chunk",
          choices: [{
            index: 0,
            delta: {
              role: "assistant",
              tool_calls: decision.toolCalls.map((tc, i) => ({
                index: i,
                id: `call_${n}_${i}`,
                type: "function",
                function: { name: tc.name, arguments: JSON.stringify(tc.args || {}) },
              })),
            },
            finish_reason: null,
          }],
        },
        { id, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] },
      ];
    } else {
      chunks = [
        { id, object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant", content: decision.text || "Done." }, finish_reason: null }] },
        { id, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
      ];
    }

    return route.fulfill({
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      },
      body: formatSse(chunks.map(chunk => ({ ...chunk, model: "kula-scripted-fixture" }))),
    });
  });

  return { log };
}
