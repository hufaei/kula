// Full Playwright E2E test for Kula (happy path, confirm.html cross-origin return link,
// zero sly_data leak to LLM, and prescreen-fail -> tool-library backup ring).
// Usage:
//   node scripts/test-e2e.mjs --local [--shots <dir>]
//   node scripts/test-e2e.mjs --live  [--shots <dir>]
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { attachMockLlm } from "./mock-llm-script.mjs";
import { SITES } from "./build.mjs";
import { startServers } from "./dev-serve.mjs";

function detectChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const candidates = process.platform === "win32"
    ? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"]
    : process.platform === "darwin"
      ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return candidates.find(p => fs.existsSync(p)) || undefined;
}

function loadPlaywright() {
  const req = createRequire(import.meta.url);
  if (process.env.PLAYWRIGHT_CORE_DIR && fs.existsSync(process.env.PLAYWRIGHT_CORE_DIR)) {
    return req(process.env.PLAYWRIGHT_CORE_DIR);
  }
  return req("playwright-core");
}

const CHROME = detectChrome();

const isLive = process.argv.includes("--live");
const shotsIdx = process.argv.indexOf("--shots");
const shotsDir = shotsIdx >= 0 ? path.resolve(process.argv[shotsIdx + 1]) : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));

function lastUserMessage(body) {
  const msgs = (body.messages || []).filter(m => m.role === "user");
  const last = msgs[msgs.length - 1]?.content;
  return typeof last === "string" ? last : JSON.stringify(last || "");
}

function makeDecider({ failMaple = false } = {}) {
  return function decide(body, _n, offered) {
    const called = new Set();
    for (const m of body.messages || []) {
      for (const tc of m.tool_calls || []) called.add(tc.function?.name);
    }
    const sys = String((body.messages || []).find(m => m.role === "system")?.content || "");
    const userText = lastUserMessage(body);

    if (offered.length === 1 && offered[0] === "website_submit_prescreen") {
      const reject = failMaple && JSON.parse(userText).offer_tag === "commuter_bike";
      const args = reject ? { verdict: "fail", clause_id: "", terms: "No public meetup." }
        : { verdict: "pass", clause_id: "c1" };
      return { toolCalls: [{ name: offered[0], args }] };
    }
    // Community swap_desk agent
    if (offered.includes("website_list_open_offers")) {
      if (/check concessions|submit_prescreen|pre-screen|fixit-01|maple-01/i.test(userText)) {
        const isFixit = /Fixit Cafe/i.test(sys);
        const offerId = isFixit ? "fixit-01" : "maple-01";
        const wantId = isFixit ? "riverside-01" : "you";
        if (!called.has("website_check_concession")) {
          return { toolCalls: [{ name: "website_check_concession", args: { offer_id: offerId } }] };
        }
        if (!called.has("website_submit_prescreen")) {
          if (!isFixit && failMaple) {
            return {
              toolCalls: [{
                name: "website_submit_prescreen",
                args: {
                  offer_id: "maple-01",
                  want_id: "you",
                  clause_id: "",
                  verdict: "fail",
                  terms: "Maya cannot make it to Library Plaza this weekend.",
                },
              }],
            };
          }
          return {
            toolCalls: [{
              name: "website_submit_prescreen",
              args: {
                offer_id: offerId,
                want_id: wantId,
                clause_id: "c1",
                verdict: "pass",
              },
            }],
          };
        }
        return { text: "Pre-screen recorded privately (awaiting member confirmation)." };
      }
      if (!called.has("website_list_open_offers")) {
        return { toolCalls: [{ name: "website_list_open_offers", args: {} }] };
      }
      return { text: "Sent 15 open offers privately." };
    }

    // Hub ring_broker agent
    if (/website_issue_proposal|create a swap proposal/i.test(userText)) {
      if (!called.has("website_issue_proposal")) {
        return { toolCalls: [{ name: "website_issue_proposal", args: {} }] };
      }
      return { text: "Proposal created." };
    }

    if (/pre-screen|fixit-01|maple-01|forwarding each quoted request/i.test(userText)) {
      const fixitTool = offered.find(n => /fixit_swap_desk$/.test(n));
      const mapleTool = offered.find(n => /maple_swap_desk$/.test(n));
      const pending = [];
      if (fixitTool && !called.has(fixitTool)) {
        pending.push({ name: fixitTool, args: { request: "Pre-screen offer_id=fixit-01 want_id=riverside-01: stereo amplifier, hum, requester covers small parts if fixed" } });
      }
      if (mapleTool && !called.has(mapleTool)) {
        pending.push({ name: mapleTool, args: { request: "Pre-screen offer_id=maple-01 want_id=you: public meetup required" } });
      }
      if (pending.length) return { toolCalls: pending };
      if (!called.has("website_find_rings")) {
        return { toolCalls: [{ name: "website_find_rings", args: {} }] };
      }
      return { text: "Pre-screen checks finished." };
    }

    // Default Turn 1: call all 4 communities, then website_find_rings on next step
    const partners = offered.filter(n => /_swap_desk$/.test(n) && !called.has(n));
    if (partners.length) {
      return {
        toolCalls: partners.map(name => ({ name, args: { request: "List your open swap offers." } })),
      };
    }
    if (offered.includes("website_find_rings") && !called.has("website_find_rings")) {
      return { toolCalls: [{ name: "website_find_rings", args: {} }] };
    }
    return { text: "Checked all boards." };
  };
}

async function seedKey(page, hubUrl) {
  await page.goto(hubUrl, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="assistant-toggle"]', { timeout: 20000 });
  await page.click('[data-testid="assistant-toggle"]');
  await page.waitForSelector("#ns-key", { timeout: 20000 });
  await page.fill("#ns-key", "otk_e2e_standin_key_123456");
  await sleep(350);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 20000 }),
    page.click("#ns-apply"),
  ]);
  await page.waitForSelector('#assistant-dot[data-state="ready"]', { timeout: 20000 });
  await sleep(200);
}

async function waitForStage(page, expectedStage, { autoConfirmDialog = false, timeoutMs = 45000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const allowBtn = await page.$(".ns-consent .ns-consent-actions button:not(.ghost)");
    if (allowBtn) {
      await allowBtn.click().catch(() => {});
      await sleep(150);
    }
    if (autoConfirmDialog) {
      const dlgConfirm = await page.$("dialog.assistant-review button:not(.assistant-decline)");
      if (dlgConfirm) {
        await dlgConfirm.click().catch(() => {});
        await sleep(150);
      }
    }
    const stage = await page.evaluate(() => document.body.dataset.stage);
    const busy = await page.evaluate(() => {
      const btn = document.querySelector("#primary-cta");
      return !btn || (btn.disabled && document.body.dataset.stage !== "proposed");
    });
    if (stage === expectedStage && !busy) {
      // Close drawer once turn finishes so gallery screenshots showcase the uncluttered stage.
      await page.evaluate(() => {
        const d = document.querySelector("#assistant-drawer");
        if (d && !d.hidden) document.querySelector("#assistant-close")?.click();
      });
      await sleep(450);
      return;
    }
    await sleep(250);
  }
  const actual = await page.evaluate(() => ({ stage: document.body.dataset.stage, notice: document.querySelector("#hub-notice")?.textContent }));
  throw new Error(`Timed out waiting for stage '${expectedStage}', got ${JSON.stringify(actual)}`);
}

async function shot(page, name) {
  if (!shotsDir) return;
  await page.screenshot({ path: path.join(shotsDir, name), fullPage: true });
}

const { chromium } = loadPlaywright();
const hubUrl = isLive ? "https://kula-hub.pages.dev/" : SITES[0].localOrigin + "/";
let servers = null;

try {
  if (!isLive) {
    servers = startServers({ localRewrite: true, verbose: false });
    await sleep(1800);
  }

  const browser = await chromium.launch({ executablePath: CHROME, headless: true });

  // === JOURNEY 1: Happy path (Turn 1 -> Turn 2 -> Turn 3 -> confirm.html -> 4/4 pickup ticket) ===
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const mock = await attachMockLlm(context, {
      decide: makeDecider({ failMaple: false }),
      leakPattern: /Olympus OM-1|Grandpa's old stereo|7-speed commuter bike/i,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));

    await seedKey(page, hubUrl);
    assert.equal(await page.inputValue("#offer-input"), "");
    assert.equal(await page.inputValue("#want-input"), "");
    await page.click("#choose-example");
    await page.click('[data-preset-id="monitor-for-bike"]');
    await shot(page, "01-initial.png");

    // Turn 1
    const logBeforeT1 = mock.log.length;
    await page.click('[data-testid="primary-cta"]');
    await waitForStage(page, "gaps");

    const t1Logs = mock.log.slice(logBeforeT1);
    assert.equal(t1Logs.some(l => l.leaked), false, "Turn 1 leaked raw listing text to LLM!");
    const dotCount = await page.locator("[data-listing-dot]").count();
    assert.equal(dotCount, 60, `Expected 60 listing dots, got ${dotCount}`);
    const gapEdgeCount = await page.locator('[data-edge-status="gap"]').count();
    assert.equal(gapEdgeCount, 2, `Expected 2 gap edges, got ${gapEdgeCount}`);
    await shot(page, "02-gaps-loaded.png");

    // Turn 2
    await page.click('[data-testid="primary-cta"]');
    await waitForStage(page, "ring");
    assert.equal(await page.locator('[data-testid="result-card"]').isVisible(), true);
    assert.equal(await page.locator('[data-edge-status="prescreened"]').count(), 2);
    await shot(page, "03-ring-found.png");

    // Turn 3 (irreversible confirmation dialog)
    const beforeProposal = mock.log.length;
    await page.click('[data-testid="primary-cta"]');
    await waitForStage(page, "proposed", { autoConfirmDialog: true });
    assert.equal(mock.log.length, beforeProposal, "Creating the proposal should only need browser confirmation");
    assert.equal(await page.locator('[data-testid="proposal-progress"]').textContent(), "1/4 confirmed");

    // Open Maya's confirm.html on Maple Hall's own origin
    const mayaHref = await page.locator('[data-testid="confirm-link-maple-01"]').getAttribute("href");
    assert.ok(mayaHref.includes("/confirm.html?demo=1#proposal="), `Bad confirm href: ${mayaHref}`);
    const mayaPage = await context.newPage();
    mayaPage.on("pageerror", e => errors.push(e.message));
    await mayaPage.goto(mayaHref, { waitUntil: "domcontentloaded" });
    await mayaPage.waitForSelector('[data-testid="confirm-swap-btn"]', { timeout: 10000 });
    await shot(mayaPage, "04-maple-confirm.png");
    await mayaPage.click('[data-testid="confirm-swap-btn"]');
    const returnHref = await mayaPage.locator('[data-testid="confirm-return-link"]').getAttribute("href");
    const returnCode = await mayaPage.locator('[data-testid="confirm-return-code"]').textContent();
    assert.ok(returnHref.includes("#confirm="));

    // A same-browser role returns through Maple Hall's own button.
    await mayaPage.click('[data-testid="confirm-return-link"]');
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="proposal-progress"]')?.textContent === "2/4 confirmed");
    assert.ok((await page.locator('[data-edge-status="confirmed"]').count()) >= 1);

    // Confirm remaining 2 members via paste-code input on original Hub tab -> 4/4 pickup ticket
    const [proposalId, , termsHash] = returnCode.split(".");
    for (const memberId of ["fixit-01", "riverside-01"]) {
      await page.fill('[data-testid="paste-confirm-input"]', `${proposalId}.${memberId}.${termsHash}`);
      await page.click('[data-testid="paste-confirm-btn"]');
      await page.click('[data-testid="record-reply"]');
      await page.waitForFunction(id =>
        !document.querySelector('[data-testid="confirm-link-' + id + '"]'), memberId);
    }
    assert.equal(await page.locator('[data-testid="proposal-progress"]').textContent(), "4/4 confirmed");
    assert.equal(await page.locator('[data-testid="pickup-ticket"]').isVisible(), true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(120);
    await shot(page, "05-complete-ticket.png");

    await page.click('[data-testid="assistant-toggle"]');
    await sleep(350);
    if (shotsDir) {
      await page.screenshot({ path: path.join(shotsDir, "06-drawer-open.png"), fullPage: false });
    }

    assert.deepEqual(errors, [], `Page errors during Journey 1: ${errors.join("; ")}`);
    await context.close();
    console.log("PASS: Journey 1 (60 listings via sly_data, 2 gaps -> amber ring -> P4 dialog -> cross-origin confirm -> 4/4 pickup ticket)");
  }

  // === JOURNEY 2: A failed condition reveals a new route for review ===
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    await attachMockLlm(context, { decide: makeDecider({ failMaple: true }) });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));

    await seedKey(page, hubUrl);
    assert.equal(await page.inputValue("#offer-input"), "");
    assert.equal(await page.inputValue("#want-input"), "");
    await page.click("#choose-example");
    await page.click('[data-preset-id="monitor-for-bike"]');
    await page.click('[data-testid="primary-cta"]');
    await waitForStage(page, "gaps");

    await page.click('[data-testid="primary-cta"]');
    await waitForStage(page, "gaps");
    const gapText = await page.locator("#gap-list-slot").textContent();
    assert.match(gapText, /Nadia|Devon|drill|router/i, `Expected tool-library backup ring gap, got: ${gapText}`);
    assert.deepEqual(errors, [], `Page errors during Journey 2: ${errors.join("; ")}`);
    await context.close();
    console.log("PASS: Journey 2 (Maya prescreen fail -> tool-library backup ring gaps)");
  }

  await browser.close();
  console.log(`\nALL E2E JOURNEYS PASSED (${isLive ? "live" : "local"}).`);
} finally {
  servers?.stop();
}
