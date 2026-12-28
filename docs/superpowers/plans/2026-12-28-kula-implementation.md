# Kula Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use jl-subagent-driven-development or jl-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy Kula — a 5-site Open Agentic Web multi-party swap network on Cloudflare Pages using the unmodified official `agentic-web` browser runtime — passing Stage 1 (`check_site.mjs` PASS, `check_partner.mjs` zero ERROR) and completing the full Phase 0–5b swap-ring flow with zero-cost scripted tests plus real-key verification.

**Architecture:** Static monorepo with zero bundler and zero runtime npm dependencies. One `shared/` source holds the unmodified official `runtime/` plus three pure ES modules (`catalog.js`, `ring-engine.js`, `proposal.js`). `scripts/build.mjs` copies `runtime/` and the needed `shared/` modules into each of the 5 standalone site roots under `sites/`, generates `_headers`, and invokes the official `build_network.mjs` to emit `.network.json`, discovery files, and `bridge/` artifacts. Community sites share read-only actions (`list_open_offers`, `check_concession`, `submit_prescreen`) via `bridge/bridge-actions.js`, passing structured offers and validated prescreens back to the Hub through `sly_data` so listing data never enters any LLM prompt.

**Tech Stack:** Node.js 24 (`node --test`, ESM), vanilla HTML/CSS/ES Modules, inline SVG map, official `cognizant-ai-labs/agentic-web` `runtime/` and `build_network.mjs`, Cloudflare Pages (`wrangler pages deploy` + GitHub Actions), Playwright (`playwright-core` in scratch dir or dev tool) for automated browser E2E.

**Spec:** [docs/superpowers/specs/2026-12-25-kula-design.md](../specs/2026-12-25-kula-design.md)

## Global Constraints

- **Official `runtime/` untouched**: Copy `skills/agentify-website/runtime/` verbatim into `shared/runtime/` and into every site; never modify any file in `runtime/`. Never alter strings that `check_site.mjs` depends on: `(asks you first)`, `Error from tool`, `The user declined`, `Hand off to the`, `data-d="decline"`.
- **Published router & model**: Every site's `agent-manifest.json` keeps `llm_router.base_url: "https://api.otari.ai/api/v1"`, `llm_router.byok_router: "https://api.otari.ai/api/v1"`, `llm_router.mock: false`; every `.hocon` sets `llm_config.model_name: "alibaba/qwen3.8-flash"`.
- **Site domains (HTTPS)**:
  - Hub: `https://kula-hub.pages.dev` (`kula_hub`, front agent `ring_broker`)
  - Maple Hall: `https://kula-maple-hall.pages.dev` (`maple_swap_desk`, front agent `swap_desk`)
  - Riverside: `https://kula-riverside.pages.dev` (`riverside_swap_desk`, front agent `swap_desk`)
  - Fixit Cafe: `https://kula-fixit-cafe.pages.dev` (`fixit_swap_desk`, front agent `swap_desk`)
  - Tool Library: `https://kula-tool-library.pages.dev` (`tool_library_swap_desk`, front agent `swap_desk`)
- **Peer policy & `sly_data`**: Hub `peer_policy.mode: "closed"`, `allowed_peers` lists exact HTTPS origins of the 4 communities; `sly_data` allow rules always name explicit fields (`offers_<community>`, `prescreen_<community>`, `proposal_id`), never `true` or `"*"`. Hub `allow.to_upstream` exposes only `["proposal_id"]` so no `"Private to you"` notes spam the chat with listings.
- **Stage 1 marks & actions**: Set `data-agent-check` (`key`, `key-save`, `input`, `send`) on `#ns-key`, `#ns-apply`, `#ns-input`, `#ns-send` from `site.js` right after `boot()`. `find_rings` (`effect: "read"`) accepts empty input and returns a non-refusal result even with no community data. `issue_proposal` (`effect: "irreversible"`) always opens `AssistantMount.DIALOGS.issue_proposal` first, even when no ring exists (`P4 PASS`).
- **Runtime per-message budgets**: ≤4 partner calls, 1 per partner network, ≤24 agent calls, ≤90 s (consent/confirm time excluded), max nesting depth 5. Partner requests ≤140 chars with zero PII.
- **Privacy & honesty**: Zero PII in `listings.json`, proposals, URL fragments, or partner requests. `expiresAt: "2027-12-31"` on all demo listings. Pre-screens are always labeled `"Pre-screen passed (not yet confirmed)"`, never `"agreed"`. `termsHash` detects accidental edits only, not identity.
- **Language**: All site UI and demo listings in English; docs and user communication in Chinese.
- **Cloudflare Pages**: Bot Fight Mode disabled on all 5 projects; `_headers` sets `Access-Control-Allow-Origin: *` on public agent files and `listings.json`, CSP on `/runtime/sandbox-worker.js`, and no `X-Frame-Options` / `frame-ancestors` on `/bridge/`.
- **Cost & environment**: Develop against `scripts/mock-llm-router.mjs` (zero cost); run Chrome/`check_site.mjs`/Playwright outside the Windows sandbox; probe local servers in the same command that starts them.
- **Human-only & git rules**: Never draft final Devpost prose or video scripts (outlines + fact checks only). Local commits per task are fine; ask the user before `git push`.
- **Note on spec §6.1 wording**: §6.1 says "共享两个只读操作" then lists 3 (`list_open_offers`, `check_concession`, `submit_prescreen`). All 3 are `effect: "read"` and all 3 are implemented. Because a community bridge cannot fetch another community's `listings.json`, `submit_prescreen` validates `offer_id` (exists & unexpired in local `listings.json`) and `clause_id` (belongs to `offer_id.concessions`), checks `want_id` is a valid non-empty ID string, and records the result in `prescreen_<community>`; Hub `find_rings` cross-checks `want_id` against all loaded listings plus `"you"`.
- **Note on `callerOrigins`**: All 3 bridge actions are public read-only/validation operations with zero PII and zero mutation, so `callerOrigins` defaults to `["*"]` (works both locally and on Cloudflare Pages, and lets any external open agentic site query a community board; `templates/community/README.md` documents how deployers can narrow it to exact origins).
- **Note on §6 2-agent INFO (`N5`)**: Hub keeps a single front agent (`ring_broker`) to stay fast under the 90 s Turn 1 budget; Stage 1 accepts 1 agent with INFO.
- **Note on spec §5 data honesty**: `concessions` in `listings.json` contain strictly `{ id, text }` — no hidden machine-readable `grants` field. Semantic judgment belongs to the community LLM.

## Review Focus

1. **Cross-community `submit_prescreen` validation**: Sam's `fixit` bridge cannot fetch Leo's `riverside` `listings.json`, so rejecting unknown `want_id` locally would break every valid cross-community prescreen, while skipping validation on `offer_id`/`clause_id` or `want_id` in Hub would let hallucinated IDs turn red edges amber. Tested in Task 5 (`community-actions.test.mjs`) and Task 6 (`hub-actions.test.mjs`).
2. **Tampered, unknown, or duplicate `#confirm=` return links**: A modified fragment, mismatched `termsHash`, wrong member, duplicate confirmation click, or return link opened when `localStorage` lacks that proposal must fail gracefully with an honest message and never advance progress past `4/4` or crash. Tested in Task 3 (`proposal.test.mjs`) and Task 6 (`hub-actions.test.mjs`).
3. **Prescreen `"fail"`, declined consent, or partner error on Turn 2**: If a community agent returns `verdict: "fail"`, is declined on the consent card, errors, or finishes without calling `submit_prescreen`, that edge must stay red with the honest reason and flip the primary button to `"Exclude & find another ring"` — never turn amber or silently retry. Tested in Task 6 (`hub-actions.test.mjs`) and Task 8 (`test-e2e.mjs`).
4. **Backup ring outranking main ring or leaking into T=0**: With all 60 listings loaded, exact-match T=0 must yield 0 rings; before Maya is excluded, gap selection must deterministically pick the 2 main-ring gaps (`fixit-01→riverside-01`, `maple-01→you`), not the backup ring; after Maya is excluded, the backup ring via `tool-library` must surface cleanly. Tested in Task 2 (`ring-engine.test.mjs`) and Task 4 (`dataset.test.mjs`).
5. **Stage 1 chat locator & empty-state actions**: Custom left-panel controls must not steal focus/identification from `#ns-input`/`#ns-send`/`#ns-key`/`#ns-apply` (protected by `data-agent-check`); `find_rings` must return non-refusal with zero community data; `issue_proposal` must open its confirmation dialog first even when no ring exists. Tested in Task 6 (`hub-actions.test.mjs`) and Task 1/Task 8 (`check_site.mjs`).

## File Structure

```text
d:\Dev\kula\
  package.json
  LICENSE
  README.md
  .gitignore
  .github/workflows/deploy.yml
  scripts/
    build.mjs                 # copies shared/runtime & shared/*.js into sites/*, writes _headers, runs official build_network.mjs
    verify-all.mjs            # build --check, check_partner.mjs (x4), check_site.mjs (Hub)
    dev-serve.mjs             # serves 5 sites on distinct loopback hostnames/ports (127.0.0.1:8080, localhost:8081..8084)
    mock-llm-router.mjs       # scripted OpenAI-compatible SSE router (zero cost, configurable per-turn scripts & leak checks)
    deploy.mjs                # runs wrangler pages deploy for all 5 sites
    test-e2e.mjs              # Playwright E2E (happy path, confirm return link, prescreen-fail/exclude/alt ring, optional online smoke)
  shared/
    runtime/                  # verbatim copy of official agentic-web/skills/agentify-website/runtime/
    catalog.js                # categories/tags, handoff enums, Hub presets, helper labels
    ring-engine.js            # pure findRings(), buildEdges(), selectCandidateGaps(), validatePrescreen()
    proposal.js               # canonical proposal payload, short SHA-256 termsHash, fragment encode/decode, confirm link parser, pickup phrase
    headers-template.txt      # Cloudflare Pages _headers template
  templates/
    community/                # P0 reusable community board template (4-step PR onboarding)
      README.md
      index.html
      styles.css
      assistant.css
      site.js
      site-actions.js
      confirm.html
      confirm.js
      listings.json
      agent-manifest.json
      links.json
      community_swap_desk.hocon
      bridge/bridge-actions.js
  sites/
    hub/                      # kula-hub.pages.dev (source + generated build outputs + runtime/)
      index.html
      styles.css
      assistant.css
      hub-state.js            # in-memory offer/prescreen cache, excluded IDs, localStorage proposal store
      map-svg.js              # zero-dependency SVG network map (4 nodes, 60 dots, red/amber/green edges)
      trace-feed.js           # plain-English live feed driven by TraceBus events
      proposal-panel.js       # per-member rows, copy message, progress N/4, decline/exclude button, pickup ticket
      hub-app.js              # left-panel form/presets/rules, stage-adaptive primary button, #ns-input/#ns-send bridge
      site.js                 # AssistantMount, GREETING, DIALOGS, reviewDetails, data-agent-check marks
      site-actions.js         # registers find_rings & issue_proposal
      kula_hub.hocon
      agent-manifest.json
      links.json
    maple/                    # kula-maple-hall.pages.dev (15 listings, amber theme)
    riverside/                # kula-riverside.pages.dev (15 listings, teal/blue theme)
    fixit/                    # kula-fixit-cafe.pages.dev (15 listings, terracotta/green theme)
    tool-library/             # kula-tool-library.pages.dev (15 listings, indigo/slate theme)
  tests/
    ring-engine.test.mjs
    dataset.test.mjs
    proposal.test.mjs
    community-actions.test.mjs
    hub-actions.test.mjs
    site-config.test.mjs
```

---

### Task 1: Day 1–2 Online Verification & Monorepo Scaffold

> Completes §10 Day 1–2 remaining items **before** building product UI: Cloudflare Pages deploy, Bot Fight Mode off, online `check_site.mjs` PASS, online HTTPS cross-site `sly_data` test, and real-key Turn 1 (4-community) latency measurement.

**Files:**
- Create: `package.json`, `LICENSE` (MIT), `.gitignore`
- Create: `shared/runtime/` (verbatim copy from official `cognizant-ai-labs/agentic-web` `skills/agentify-website/runtime/`), `shared/runtime-sha256.json` (lockfile of every file's SHA-256 hash so tests catch accidental edits)
- Create: `shared/headers-template.txt`
- Create: `scripts/build.mjs`, `scripts/dev-serve.mjs`, `scripts/mock-llm-router.mjs`, `scripts/deploy.mjs`
- Create: `.github/workflows/deploy.yml`
- Create (minimal skeletons, expanded in Tasks 5–7): `sites/hub/{index.html,assistant.css,site.js,site-actions.js,kula_hub.hocon,agent-manifest.json,links.json}` and 4 minimal community stubs `sites/{maple,riverside,fixit,tool-library}/{index.html,assistant.css,site.js,site-actions.js,bridge/bridge-actions.js,listings.json,<name>_swap_desk.hocon,agent-manifest.json,links.json}` (1 stub listing each for the Day 1–2 latency probe)

**Interfaces:**
- Produces:
  - `AGENTIC_WEB_DIR` env var (defaults to this session's scratch clone `agentic-web/`).
  - `npm run build` → `node scripts/build.mjs` (flags: `--check` skips writes and verifies generated files match).
  - `npm test` → `node --test "tests/*.test.mjs"`.
  - `scripts/mock-llm-router.mjs` exports `startMockRouter({ port, script, onRequest }) -> Promise<{ server, url, log, close }>` where `script(reqBody, callIndex)` returns `{ toolCall: { name, args } } | { text: string }`.
  - `scripts/deploy.mjs` deploys `sites/hub` → `kula-hub`, `sites/maple` → `kula-maple-hall`, `sites/riverside` → `kula-riverside`, `sites/fixit` → `kula-fixit-cafe`, `sites/tool-library` → `kula-tool-library`.
  - `shared/headers-template.txt` parameterized with `__NETWORK_FILE__` → emits CORS `*` for `/agent-manifest.json`, `/__NETWORK_FILE__`, `/links.json`, `/agent-mcp.json`, `/listings.json`, `/.well-known/nsdeploy.json`, `/.well-known/nsdeploy-agent.json`, and CSP `default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` on `/runtime/sandbox-worker.js` (no `X-Frame-Options` or `frame-ancestors` on `/bridge/`).

- [ ] **Step 1: Obtain official `agentic-web` clone and copy `runtime/` verbatim**
  - Clone `https://github.com/cognizant-ai-labs/agentic-web` (`--depth 1`) into this conversation's scratch dir (only if unreadable or stale).
  - Copy `skills/agentify-website/runtime/` verbatim into `d:\Dev\kula\shared\runtime/`.
  - Generate `shared/runtime-sha256.json` mapping each relative path inside `shared/runtime/` to its SHA-256 hex digest and recording the upstream commit SHA.

- [ ] **Step 2: Create repo scaffolding (`package.json`, `LICENSE`, `.gitignore`, `shared/headers-template.txt`, `scripts/build.mjs`, `scripts/dev-serve.mjs`, `scripts/mock-llm-router.mjs`, `scripts/deploy.mjs`, `.github/workflows/deploy.yml`)**
  - `package.json`: `"type": "module"`, `"engines": { "node": ">=22" }`, scripts (`build`, `build:check`, `test`, `verify`, `deploy`), zero runtime dependencies.
  - `scripts/build.mjs`: for each site in `SITE_LIST` (`hub`, `maple`, `riverside`, `fixit`, `tool-library`, mapping dir `tool-library` → key `tool_library`): replace `<site>/runtime/` from `shared/runtime/`, copy needed `shared/*.js` into `<site>/lib/` (when those files exist), write `<site>/_headers` from `shared/headers-template.txt`, and run `node $AGENTIC_WEB_DIR/skills/agentify-website/scripts/build_network.mjs <site>/<net>.hocon --manifest <site>/agent-manifest.json [--check]`. Fail on any non-zero exit code.
  - `scripts/dev-serve.mjs`: spawns official `serve_site.mjs` for `hub` on `127.0.0.1:8080`, `maple` on `localhost:8081`, `riverside` on `localhost:8082`, `fixit` on `localhost:8083`, `tool-library` on `localhost:8084` (note: separate hostnames keep the key cookie away from partners).
  - `scripts/mock-llm-router.mjs`: supports CORS, `GET /v1/models`, and streaming SSE `POST /v1/chat/completions`, records `leaksOfferText` flags per request, and supports configurable tool-call scripts so Task 8 can drive Turn 1, Turn 2 (pass & fail), and Turn 3 deterministically.
  - `.github/workflows/deploy.yml`: triggered on `workflow_dispatch` or `push` to `main` touching `sites/**` or `shared/**`; uses `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets to run `node scripts/deploy.mjs`.

- [ ] **Step 3: Assemble skeleton Hub + 4 minimal community stubs with exact published HTTPS URLs**
  - All manifests use Otari (`https://api.otari.ai/api/v1`) and `alibaba/qwen3.8-flash`.
  - Skeleton Hub: `allowed_peers` lists all 4 community HTTPS origins, `allow.from_downstream.sly_data` lists `offers_{maple,riverside,fixit,tool_library}`, `find_rings` returns non-refusal with empty data, `issue_proposal` always opens `AssistantMount.DIALOGS` confirmation dialog first, `site.js` sets `data-agent-check` marks on `#ns-key`/`#ns-apply`/`#ns-input`/`#ns-send` after `boot()`.
  - Each community stub: exposes `list_open_offers` (`availability: "bridge"`, `callerOrigins: ["*"]`, writes `offers_<community>`), 1 stub listing with `expiresAt: "2027-12-31"`.
  - Run `node scripts/build.mjs` and confirm exit code 0 with no errors or unexpected warnings (only expected `N5` single-agent INFO).

- [ ] **Step 4: Deploy all 5 skeleton sites to Cloudflare Pages (disable Bot Fight Mode)**
  - Run `node scripts/deploy.mjs` (or create the 5 Pages projects via `npx wrangler pages project create` outside the sandbox with user auth).
  - Ask the user to confirm Bot Fight Mode is **OFF** in Cloudflare dashboard for the Pages account/domains (cannot be guaranteed from CLI alone).

- [ ] **Step 5: Run online Stage 1 check & online HTTPS cross-site `sly_data` probe**
  - Outside the sandbox, run:
    `node $AGENTIC_WEB_DIR/conformance/check_site.mjs https://kula-hub.pages.dev/ --scripted-only`
  - Expected: `Result: PASS` (`S2` https PASS, `P3` PASS, `P4` PASS, `P5` PASS, `P6` PASS, no bot challenge / DOWN).
  - Run a Playwright probe against `https://kula-hub.pages.dev/` using `page.route` to intercept model requests and reply with scripted tool calls (leaving the published Otari manifest untouched!): allow consent cards for all 4 communities, verify `find_rings` receives `offers_{maple,riverside,fixit,tool_library}` and zero model requests contain stub listing text.

- [ ] **Step 6: Real-key Turn 1 (4-community) latency benchmark**
  - Ask the user for a temporary low-quota key (Google AI Studio, OpenRouter free model, or Otari `alibaba/qwen3.8-flash`). Never store or commit the key.
  - Measure wall-clock time (excluding consent-card dwell time, matching runtime's `DeadlineClock`) and total model request count for Turn 1 asking all 4 communities and running `find_rings`.
  - Decision gate: if elapsed > 70 s (leaving buffer under the 90 s limit), tighten community `swap_desk` instructions or note in the plan to split Turn 1 into 2 messages (2 communities each) in Task 7.

- [ ] **Step 7: Commit**
  - Stage `package.json`, `LICENSE`, `.gitignore`, `shared/`, `scripts/`, `.github/`, `sites/` (never keys or logs).
  - `git commit -m "chore: scaffold monorepo, deploy skeleton sites, verify online Stage 1"`

---

### Task 2: Domain-Agnostic Catalog & Pure Ring Engine

**Files:**
- Create: `shared/catalog.js`
- Create: `shared/ring-engine.js`
- Test: `tests/ring-engine.test.mjs`

**Interfaces:**
- Consumes: none.
- Produces in `shared/catalog.js`:
  - `CATEGORIES`: array of `{ id, label, tags: [{ id, label }] }` covering all item categories used by the 60 listings (including `monitor`, `bike`, `camera`, `repair`, `tools`, plus distractor categories like `audio`, `furniture`, `kitchen`, `books`, `sports`, `music`).
  - `HANDOFF_MODES`: `{ DOORSTEP: "doorstep_pickup", PUBLIC_SPOT: "public_spot" }`.
  - `HUB_USER_ID = "you"`.
  - `HUB_PRESETS`: 3 presets, first preselected = `{ id: "monitor-for-bike", label: "24\" Monitor → Commuter Bike", offer: { category: "monitor", tag: "monitor_24", text: "24-inch desktop monitor, HDMI cable included, works great." }, want: { category: "bike", tag: "commuter_bike", text: "Commuter bike for getting to work in my new city." }, rules: { publicSpotOnly: true } }`; plus 2 additional presets drawn from `CATEGORIES`.
  - `COMMUNITY_META`: map for `maple`, `riverside`, `fixit`, `tool_library` with `{ key, name, origin, networkUrl, color }`.
- Produces in `shared/ring-engine.js`:
  - `makeYouListing(hubInput) -> Listing` (normalizes `{ offer, want, rules: { publicSpotOnly } }` into a node with `id: "you"`, `community: "hub"`, `member: "You"`, `handoff: publicSpotOnly ? "public_spot" : "doorstep_pickup"`).
  - `validatePrescreenRecord(record, listingsById, validYouId = "you") -> { ok: boolean, reason?: string }` (checks `offer_id` exists, `clause_id` exists in `offer.concessions`, `want_id` exists in `listingsById` or equals `validYouId`, `verdict` is `"pass"` or `"fail"`, `terms` is non-empty string ≤200 chars).
  - `findRings({ youListing, communityListings, prescreens = [], excludedIds = [], maxCycleLen = 4, maxGaps = 2, today = "2026-12-28" }) -> RingResult`:
    - `RingResult = { status: "empty" | "ring" | "gaps" | "none", rings: Cycle[], activeRing: Cycle | null, gaps: GapEdge[], failedGaps: GapEdge[], stats: { nodeCount, communityCount, exactEdgeCount, candidateEdgeCount } }`.
    - `Edge = { fromId, toId, fromCommunity, toCommunity, kind: "exact" | "semantic_gap" | "policy_gap", status: "exact" | "open_gap" | "prescreened_pass" | "prescreened_fail", reason: string, prescreen: PrescreenRecord | null }`.
    - `Cycle = { nodes: Listing[], edges: Edge[], communityKeys: string[], isRepaired: boolean }`.
    - `GapEdge = Edge & { prescreenPrompt: string }` (`prescreenPrompt` ≤140 chars, zero PII, names exact `offer_id`, `want_id`, and asks the community agent to check concessions and call `submit_prescreen`).
  - Matching rules (deterministic, zero LLM, domain-agnostic):
    - Exclude listings where `id` is in `excludedIds` or `expiresAt < today`.
    - Directed edge `u -> v` exists when `u.offer.category === v.want.category`:
      - If `u.offer.tag === v.want.tag`:
        - If `v.id === "you" && v.handoff === "public_spot" && u.handoff === "doorstep_pickup"` (or vice versa when `u` requires doorstep and `v` requires public spot only): `kind = "policy_gap"`; otherwise `kind = "exact"`.
      - Else (`u.offer.tag !== v.want.tag`): `kind = "semantic_gap"`.
    - Note: a `gap` edge becomes traversable for an active `ring` **only** when a validated `prescreen` record with matching `{ offer_id: u.id, want_id: v.id, verdict: "pass" }` exists (`status = "prescreened_pass"`). If `verdict === "fail"`, it becomes `status = "prescreened_fail"` and is reported in `failedGaps` (never traversed).
    - Enumerate simple directed cycles through `"you"` with `2 <= length <= maxCycleLen`.
    - Active rings: cycles whose edges are all `"exact"` or `"prescreened_pass"`. Sorted deterministically: length asc, community count desc, node IDs lexicographically.
    - When `activeRing` is null, evaluate candidate cycles using `<= maxGaps` open gaps (ignoring `"prescreened_fail"` edges). Sort deterministically: open-gap count asc, length asc, community count desc, node IDs lexicographically. Expose the top candidate's open gaps as `gaps` (capped at `maxGaps`).

- [ ] **Step 1: Write failing tests in `tests/ring-engine.test.mjs`**
  - `test("returns empty status when no community listings are loaded")` → `{ status: "empty", rings: [], activeRing: null, gaps: [] }`.
  - `test("exact 2-cycle and 4-cycle through you are found and ignore disconnected cycles")`.
  - `test("semantic gap and policy gap block T=0 ring until matching validated prescreens arrive")` → asserts `rings.length === 0`, `gaps.length === 2` with exact kinds (`semantic_gap`, `policy_gap`), every `prescreenPrompt.length <= 140`.
  - `test("prescreen verdict fail leaves edge in failedGaps and does not close ring")`.
  - `test("prescreen with unknown offer_id, want_id, or mismatched clause_id is rejected and ignored")`.
  - `test("excluded member removes cycle and surfaces backup candidate deterministically")`.
  - `test("expired listing (expiresAt < today) is ignored")`.
  - `test("deterministic output regardless of input listing order")` → shuffles listings and asserts deepEqual on `activeRing` and `gaps`.
  - `test("prescreen selection picks main ring deterministically before backup ring")` → tests the exact tie-break (gap count → length → community count → lexicographic node IDs).
  - `test("handles 50-node synthetic graph under 50ms with zero duplicate cycles")`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test "tests/ring-engine.test.mjs"`
  - Expected: FAIL (`Cannot find module '../shared/ring-engine.js'`).

- [ ] **Step 3: Implement `shared/catalog.js` and `shared/ring-engine.js`**
  - Follow the exact exported names and rules above. Keep `ring-engine.js` free of DOM/network/domain words (works on any category/tag).

- [ ] **Step 4: Run tests to verify pass**
  - Run: `node --test "tests/ring-engine.test.mjs"`
  - Expected: PASS (all 10 tests).

- [ ] **Step 5: Commit**
  - `git add shared/catalog.js shared/ring-engine.js tests/ring-engine.test.mjs`
  - `git commit -m "feat: add domain-agnostic catalog and deterministic ring engine"`

---

### Task 3: Proposal Payload, `termsHash`, and Return-Link Codec

**Files:**
- Create: `shared/proposal.js`
- Test: `tests/proposal.test.mjs`

**Interfaces:**
- Consumes: `Cycle` shape from `shared/ring-engine.js` (structural only, no import required).
- Produces in `shared/proposal.js`:
  - `buildProposal({ cycle, meetingPlace, meetingTime, createdAt = Date.now(), id }) -> Promise<Proposal>`
    - `Proposal = { id: string, createdAt: number, meetingPlace: string, meetingTime: string, pickupPhrase: string, termsHash: string, members: ProposalMember[] }`.
    - `ProposalMember = { listingId: string, community: string, communityOrigin: string, member: string, contactChannel: string, gives: { itemId, text }, receives: { itemId, text }, termsSummary: string, status: "confirmed" | "pending" | "declined", confirmedAt?: number }`. `"you"` starts as `"confirmed"`, all others `"pending"`.
    - Zero PII anywhere (only display name, non-PII `contactChannel`, item IDs/descriptions, meeting spot/time, terms summary).
    - `pickupPhrase`: deterministic 3-word phrase derived from `termsHash` (e.g., `"copper-kettle-maple"`).
    - `termsHash`: first 12 lowercase hex chars of SHA-256 (`crypto.subtle.digest`) over canonical sorted-key JSON of `{ id, meetingPlace, meetingTime, legs: members.map(...) }` (excluding mutable `status`/`confirmedAt` so all members share the exact same hash).
  - `encodeProposalFragment(proposal, forListingId) -> string` → base64url JSON safe for URL hash `#proposal=<encoded>` containing only the public proposal slice needed by `confirm.html` (no `status` map of others' contacts, no PII).
  - `decodeProposalFragment(hashOrFragment) -> Promise<{ ok: true, payload } | { ok: false, reason }>` → recomputes `termsHash` and rejects tampered payloads (`"Proposal link was modified and failed integrity check."`).
  - `buildConfirmReturnLink(hubOrigin, proposalId, listingId, termsHash) -> { url: string, code: string }` → `url = "${hubOrigin}/#confirm=${proposalId}.${listingId}.${termsHash}"`, `code = "${proposalId}.${listingId}.${termsHash}"`.
  - `parseConfirmReturnCode(input) -> { ok: true, proposalId, listingId, termsHash } | { ok: false, reason }` (accepts full URL, `#confirm=...`, or raw code).
  - `applyConfirmation(proposal, { proposalId, listingId, termsHash, now = Date.now() }) -> { ok: true, proposal, changed: boolean } | { ok: false, reason }`:
    - Rejects mismatched `proposalId`, mismatched `termsHash`, unknown `listingId`, or `"you"`; if already `"confirmed"`, returns `{ ok: true, proposal, changed: false }` (idempotent!).
    - Never mutates input; returns a fresh copy.
  - `applyDecline(proposal, listingId) -> { ok: true, proposal } | { ok: false, reason }`.
  - `formatInviteMessage({ member, confirmUrl, proposal }) -> string` (short copyable message for community chat channels, stating clearly it is a proposed swap awaiting confirmation).

- [ ] **Step 1: Write failing tests in `tests/proposal.test.mjs`**
  - `test("buildProposal creates deterministic termsHash, 3-word pickupPhrase, and 1/4 confirmed")`.
  - `test("encodeProposalFragment and decodeProposalFragment round-trip cleanly")`.
  - `test("decodeProposalFragment rejects tampered meetingPlace or termsSummary")`.
  - `test("decodeProposalFragment rejects malformed base64 or missing fields")`.
  - `test("buildConfirmReturnLink and parseConfirmReturnCode handle URL, hash, and raw code")`.
  - `test("applyConfirmation accepts matching hash, rejects wrong hash, wrong proposalId, and unknown member")`.
  - `test("applyConfirmation is idempotent on duplicate confirmation and never exceeds N/N")`.
  - `test("proposal payload and fragment contain no email, phone, or street address patterns")`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test "tests/proposal.test.mjs"`
  - Expected: FAIL (`Cannot find module '../shared/proposal.js'`).

- [ ] **Step 3: Implement `shared/proposal.js`**
  - Use Web Crypto (`globalThis.crypto.subtle.digest`) so the exact same module runs in Node 24 and modern browsers.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `node --test "tests/proposal.test.mjs"`
  - Expected: PASS (all 8 tests).

- [ ] **Step 5: Commit**
  - `git add shared/proposal.js tests/proposal.test.mjs`
  - `git commit -m "feat: add proposal codec, SHA-256 termsHash, and return-link parser"`

---

### Task 4: 60-Listing University-Town Demo Dataset

**Files:**
- Create (overwrite Task 1 stubs):
  - `sites/maple/listings.json` (15 listings, including `maple-01` Maya)
  - `sites/riverside/listings.json` (15 listings, including `riverside-01` Leo and `riverside-02` backup-ring member)
  - `sites/fixit/listings.json` (15 listings, including `fixit-01` Sam)
  - `sites/tool-library/listings.json` (15 listings, `"community": "tool_library"`, including `tool-01` backup-ring member)
- Test: `tests/dataset.test.mjs`

**Interfaces:**
- Consumes: `CATEGORIES`, `HUB_PRESETS`, `HANDOFF_MODES` from `shared/catalog.js`; `makeYouListing`, `findRings` from `shared/ring-engine.js`.
- Schema of every `listings.json`:
  ```json
  {
    "community": "maple",
    "name": "Maple Hall Move-Out Board",
    "origin": "https://kula-maple-hall.pages.dev",
    "listings": [
      {
        "id": "maple-01",
        "member": "Maya",
        "offer": { "category": "bike", "tag": "commuter_bike", "text": "..." },
        "want": { "category": "camera", "tag": "film_camera", "text": "..." },
        "concessions": [
          { "id": "c1", "text": "..." }
        ],
        "handoff": "doorstep_pickup",
        "contact_channel": "Maple Hall board @Maya",
        "expiresAt": "2027-12-31"
      }
    ]
  }
  ```
- **Exact main ring** (length 4, crosses 3 communities + Hub):
  - `you` (offers `monitor/monitor_24`, wants `bike/commuter_bike`, `public_spot_only`)
  - `fixit-01` Sam: offers `repair/soldering`, wants `monitor/monitor_24`, `handoff: "public_spot"`, concession `c1`: casual offer to look first, requester buys any replacement parts.
  - `riverside-01` Leo: offers `camera/film_camera`, wants `repair/stereo_amp_repair`, `handoff: "public_spot"`, casual text about Grandpa's stereo amp humming.
  - `maple-01` Maya: offers `bike/commuter_bike`, wants `camera/film_camera`, `handoff: "doorstep_pickup"`, concession `c1`: can meet at library plaza on Saturday swap day if doorstep pickup doesn't work.
- **Exact backup ring** (when `maple-01` is excluded; length 4, crosses `fixit`, `tool-library`, `riverside` + Hub, requires another prescreen):
  - `you` → `fixit-01` Sam → `tool-01` (wants `repair/cordless_drill_repair`, offers `tools/woodworking_router`, `public_spot`) → `riverside-02` (wants `tools/woodworking_router`, offers `bike/commuter_bike`, `doorstep_pickup`, concession `c1`: Sunday meetup at library steps) → `you`.
  - Note: `"fixit-01->riverside-01"` precedes `"fixit-01->tool-01"` lexicographically, so before Maya is excluded, deterministic tie-breaking selects the main ring's 2 gaps; after Maya is excluded, the backup ring's 2 gaps surface cleanly!
- **All 60 listings**: natural, conversational, everyday student/neighbor phrasing (zero robotic spec language), plausible near-miss distractors, zero emails/phones/street addresses, all `expiresAt: "2027-12-31"`.

- [ ] **Step 1: Write failing tests in `tests/dataset.test.mjs`**
  - `test("has 4 communities x 15 listings = 60 unique valid listings with expiresAt 2027-12-31")`.
  - `test("contains no PII (emails, phone numbers, street addresses) and no hidden grants field")`.
  - `test("T=0 exact match produces 0 rings and surfaces the 2 main-ring gaps")`: asserts `gaps` are `[fixit-01 -> riverside-01 (semantic_gap), maple-01 -> you (policy_gap)]`.
  - `test("repairing both main-ring gaps produces exactly 1 ring (length 4, 3 communities + Hub)")`.
  - `test("excluding maple-01 yields 0 active rings and surfaces backup-ring gaps through tool-library")`.
  - `test("repairing backup-ring gaps after excluding maple-01 produces exactly 1 ring through tool-library")`.
  - `test("every offer/want category and tag exists in shared/catalog.js")`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test "tests/dataset.test.mjs"`
  - Expected: FAIL (stub files only have 1 listing each).

- [ ] **Step 3: Author all 4 `listings.json` files (15 natural listings each)**
  - Keep distractor listings rich and plausible (cameras, bikes, lamps, repairs, kitchen gear, books, tools) while passing every graph assertion above.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `node --test "tests/dataset.test.mjs"`
  - Expected: PASS (all 7 tests).

- [ ] **Step 5: Commit**
  - `git add sites/maple/listings.json sites/riverside/listings.json sites/fixit/listings.json sites/tool-library/listings.json tests/dataset.test.mjs`
  - `git commit -m "feat: add 60 conversational university-town swap listings"`

---

### Task 5: Reusable Community Template & 4 Full Community Sites

**Files:**
- Create: `templates/community/{index.html,styles.css,assistant.css,site.js,site-actions.js,confirm.html,confirm.js,listings.json,agent-manifest.json,links.json,community_swap_desk.hocon,bridge/bridge-actions.js,README.md}`
- Update (instantiated from template with distinct color themes & community copy):
  - `sites/maple/*` (warm amber `#b45309`)
  - `sites/riverside/*` (river teal/blue `#0369a1`)
  - `sites/fixit/*` (workshop green `#15803d`)
  - `sites/tool-library/*` (slate indigo `#4338ca`)
- Modify: `scripts/build.mjs` (also copies `shared/proposal.js` → `sites/<community>/lib/proposal.js`)
- Test: `tests/community-actions.test.mjs`

**Interfaces:**
- Consumes: `decodeProposalFragment`, `buildConfirmReturnLink` from `shared/proposal.js`.
- Produces on each community site (both `site-actions.js` and `bridge/bridge-actions.js` share the same validation logic, returning `effect: "read"`, `availability: "bridge"`, `callerOrigins: ["*"]`):
  - `list_open_offers()`: fetches `./listings.json` (or `../listings.json` from bridge), filters unexpired (`expiresAt >= today`), returns `{ ok: true, count, note: "Offers sent as private data.", sly_data: { ["offers_" + community]: activeListings } }`.
  - `check_concession({ offer_id })`: returns `{ ok: true, offer_id, member, offer: listing.offer, handoff: listing.handoff, concessions: listing.concessions }` or `{ ok: false, reason }`.
  - `submit_prescreen({ offer_id, want_id, clause_id, verdict, terms })`:
    - Validates `offer_id` exists in local unexpired `listings.json`.
    - Validates `clause_id` exists in `offer.concessions`.
    - Validates `want_id` matches `/^[a-z0-9-]+$/` (non-empty, ≤48 chars).
    - Validates `verdict === "pass" || verdict === "fail"`.
    - Validates `terms` is trimmed non-empty string ≤200 chars.
    - On failure: returns `{ ok: false, reason }` without writing `sly_data`.
    - On success: returns `{ ok: true, offer_id, want_id, clause_id, verdict, note: "Pre-screen recorded as private data. This is not final member agreement.", sly_data: { ["prescreen_" + community]: { offer_id, want_id, clause_id, verdict, terms, clause_text: clause.text, community, checked_at: new Date().toISOString() } } }`.
  - Community `swap_desk.hocon`:
    - Includes `{grounding_rules}` and short `cruse: { version: 1 }` rule ("Reply in plain short text; do not render forms.").
    - First sentence clearly names the community board, what it lists, and that it pre-screens against published member concession boundaries.
    - Explicitly instructs: never say a member "agreed" — always say `"pre-screen passed"` or `"pre-screen did not pass"`; never repeat full listings (they travel privately); for prescreen requests, call `website_check_concession`, judge whether the offer + concession plausibly covers the request (leaving honest conditional caveats), then call `website_submit_prescreen` with the exact `offer_id`, `want_id`, `clause_id`, `verdict`, and short `terms`.
    - `allow.to_upstream.sly_data`: `["offers_<community>", "prescreen_<community>"]`.
    - `tools`: `["website_list_open_offers", "website_check_concession", "website_submit_prescreen"]`.
  - `confirm.html` + `confirm.js`:
    - Reads `#proposal=<encoded>` via `decodeProposalFragment`.
    - Shows the community's own branding/color/domain, exact leg ("You give", "You receive", "When & where", "Proposed terms", short `termsHash` with honest note: *"This code only detects accidental edits; confirm the person in your community chat."*).
    - Two buttons: **Confirm swap** → renders return link (`https://kula-hub.pages.dev/#confirm=...`) + copyable backup code; **Decline** → renders polite message telling the member to notify the organizer so Kula can look for another ring.
  - Community `index.html`: clean bulletin board rendering `listings.json` (showing member display name, offer, want, handoff badge, concession text, contact channel) + official `assistant-section.html`.

- [ ] **Step 1: Write failing tests in `tests/community-actions.test.mjs`**
  - `test("list_open_offers filters expired listings and writes offers_<community> to sly_data")`.
  - `test("check_concession returns concessions and handoff enum, refuses unknown offer_id")`.
  - `test("submit_prescreen accepts valid offer_id, want_id, clause_id, verdict pass/fail and writes prescreen_<community>")`.
  - `test("submit_prescreen rejects unknown offer_id, clause_id from another listing, invalid want_id, bad verdict, and overly long terms")`.
  - `test("bridge-actions.js exposes all 3 read actions with availability bridge and no DOM dependency")`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test "tests/community-actions.test.mjs"`
  - Expected: FAIL (modules missing or incomplete).

- [ ] **Step 3: Build `templates/community/` (including concise 4-step `README.md`) and all 4 community sites**
  - Keep `templates/community/README.md` covering the exact 4 steps: copy folder → fill `listings.json` → deploy static site → open PR to register in Hub (`allowed_peers`, `tools`, `link_labels`).
  - Update `scripts/build.mjs` so `shared/proposal.js` copies into each community's `lib/proposal.js`.
  - Keep `site.js` setting `data-agent-check` marks on `#ns-key`, `#ns-apply`, `#ns-input`, `#ns-send`.
  - Run `node scripts/build.mjs`.

- [ ] **Step 4: Run unit tests, deploy 4 community sites, run `check_partner.mjs` on all 4, and re-run Turn 1 real-key latency probe**
  - `node --test "tests/community-actions.test.mjs"` → PASS.
  - `node scripts/deploy.mjs` (4 community sites).
  - Run `check_partner.mjs` on all 4 live HTTPS network URLs (`--origin https://kula-hub.pages.dev`) → exit 0, zero ERROR.
  - If Task 1 flagged latency > 70 s (or wasn't run on real 60-listing data), re-run the Turn 1 real-key timing check with the user's key on the live 60-listing sites.

- [ ] **Step 5: Commit**
  - `git add templates/ scripts/build.mjs sites/maple/ sites/riverside/ sites/fixit/ sites/tool-library/ tests/community-actions.test.mjs`
  - `git commit -m "feat: add reusable community template and 4 full community swap desks"`

---

### Task 6: Hub Agent Network, State Store, and Site Actions

**Files:**
- Create: `sites/hub/hub-state.js`
- Modify: `sites/hub/kula_hub.hocon`, `sites/hub/agent-manifest.json`, `sites/hub/links.json`, `sites/hub/site.js`, `sites/hub/site-actions.js`
- Test: `tests/hub-actions.test.mjs`, `tests/site-config.test.mjs`

**Interfaces:**
- Consumes: `HUB_PRESETS`, `COMMUNITY_META` from `shared/catalog.js`; `makeYouListing`, `findRings`, `validatePrescreenRecord` from `shared/ring-engine.js`; `buildProposal`, `applyConfirmation`, `applyDecline`, `parseConfirmReturnCode` from `shared/proposal.js`.
- Produces in `sites/hub/hub-state.js`:
  - `HubState` class (instantiated once on Hub page; also pure-testable with an injected storage mock):
    - `youConfig` (`{ offer, want, rules: { publicSpotOnly } }`, default `HUB_PRESETS[0]`).
    - `offersByCommunity` (`Map<communityKey, Listing[]>`), `prescreens` (`Map<"${offer_id}->${want_id}", PrescreenRecord>`), `excludedIds` (`Set<string>`).
    - `lastRingResult` (`RingResult | null`), `activeProposal` (`Proposal | null`), `stage` (`"idle" | "loaded" | "gaps" | "ring" | "proposed" | "complete" | "failed_prescreen"`).
    - `ingestSlyData(slyData)` → merges `offers_*` and validates/stores `prescreen_*` (validating `offer_id`/`clause_id` against loaded listings and `want_id` against loaded listings + `"you"`!).
    - `computeRings()` → calls `findRings`, stores `lastRingResult`, updates `stage`, notifies subscribers.
    - `excludeMember(listingId)` → adds to `excludedIds`, clears active proposal, recomputes `lastRingResult`.
    - `saveProposal(proposal)` / `loadProposal(proposalId)` → `localStorage` under key `kula:proposal:<id>` (zero PII).
    - `handleReturnCode(input)` → parses `#confirm=...`, loads proposal from `localStorage`, calls `applyConfirmation`, saves on change, notifies subscribers; returns `{ ok, message, proposal }`.
    - `subscribe(fn) -> unsubscribe`.
- Produces in `sites/hub/site-actions.js`:
  - `find_rings` (`effect: "read"`, `slyData: { reads: ["offers_maple", "offers_riverside", "offers_fixit", "offers_tool_library", "prescreen_maple", "prescreen_riverside", "prescreen_fixit", "prescreen_tool_library"], writes: [] }`, `inputSchema: { type: "object", properties: {}, additionalProperties: false }`):
    - Calls `state.ingestSlyData(context?.slyData || {})`, then `state.computeRings()`.
    - Returns short summary string ONLY (never dumps 60 listings to LLM!), e.g.:
      - Empty: `{ ok: true, rings: 0, summary: "0 rings; no community data loaded yet." }`
      - Gaps: `{ ok: true, rings: 0, gaps: result.gaps.map(...), summary: "0 rings; 2 repairable gaps: ..." }`
      - Ring: `{ ok: true, rings: 1, members: [...], summary: "1 swap ring found (4 members across 3 communities). All gap checks are pre-screens only, not final agreement." }`
      - Failed prescreen: `{ ok: true, rings: 0, failedGaps: [...], summary: "0 rings; pre-screen did not pass for ..." }`
  - `issue_proposal` (`effect: "irreversible"`, `slyData: { reads: [], writes: ["proposal_id"] }`, `inputSchema: { type: "object", properties: {}, additionalProperties: false }`):
    - **Always** opens confirmation dialog first (`AssistantMount.reviewDetails` returns readable ring summary when a ring exists, or `{ "Status": "No active swap ring yet — confirming will make no proposal." }` when none exists — **never** returns `{ refusal }` before dialog!).
    - Inside `execute`: if `!state.lastRingResult?.activeRing`, returns `{ ok: false, reason: "There is no swap ring to propose yet." }`. Otherwise calls `buildProposal(...)`, persists to `HubState` / `localStorage`, returns `{ ok: true, proposalId, memberCount, summary: "Proposal created. Share each member's link via their community channel.", sly_data: { proposal_id: proposalId } }`.
- `sites/hub/kula_hub.hocon`:
  - `max_steps: 12`, `llm_config.model_name: "alibaba/qwen3.8-flash"`, `{grounding_rules}`, `{partner_rules}`, short `cruse: { version: 1 }`.
  - `link_labels` for all 4 exact HTTPS community network URLs.
  - `allow.from_downstream.sly_data`: all 4 `offers_*` and 4 `prescreen_*` field names.
  - `allow.to_upstream.sly_data`: `["proposal_id"]`.
  - Instructions strictly forbid inferring rings, chaining communities (star topology only), putting PII in requests, keeping partner requests ≤140 chars, and reporting pre-screens as `"agreed"`.

- [ ] **Step 1: Write failing tests in `tests/hub-actions.test.mjs` and `tests/site-config.test.mjs`**
  - `hub-actions.test.mjs`:
    - `test("find_rings returns non-refusal summary with empty slyData")`.
    - `test("find_rings caches offers across turns so Turn 2 prescreen closes ring")`.
    - `test("find_rings rejects spoofed prescreen referencing invalid want_id or mismatched clause_id")`.
    - `test("find_rings handles prescreen verdict fail by keeping stage failed_prescreen")`.
    - `test("issue_proposal dialogContent opens dialog even when no ring exists (P4 PASS)")`.
    - `test("issue_proposal execute refuses without ring and creates proposal with ring writing proposal_id only")`.
    - `test("HubState handleReturnCode updates progress, rejects bad hash, ignores unknown proposal, handles duplicate idempotently")`.
  - `site-config.test.mjs`:
    - `test("shared/runtime and all 5 sites/*/runtime match runtime-sha256.json verbatim")`.
    - `test("all 5 manifests keep Otari default router and alibaba/qwen3.8-flash")`.
    - `test("Hub allowed_peers lists exact 4 community HTTPS origins and peer_policy closed")`.
    - `test("no network allows sly_data true or *")`.
    - `test("all sites include required data-agent-check wiring and _headers CORS/CSP rules")`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test "tests/hub-actions.test.mjs" "tests/site-config.test.mjs"`
  - Expected: FAIL.

- [ ] **Step 3: Implement `hub-state.js`, `site-actions.js`, `site.js`, `kula_hub.hocon`, `agent-manifest.json`, `links.json` and run `node scripts/build.mjs`**
  - Check `build.mjs` succeeds cleanly with zero errors.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `node --test "tests/hub-actions.test.mjs" "tests/site-config.test.mjs"`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add sites/hub/ tests/hub-actions.test.mjs tests/site-config.test.mjs`
  - `git commit -m "feat: add Hub ring_broker network, state store, and site actions"`

---

### Task 7: Hub Visual Interface (3-Column Layout, SVG Map, Trace Feed, Proposal Panel)

**Files:**
- Create: `sites/hub/map-svg.js`, `sites/hub/trace-feed.js`, `sites/hub/proposal-panel.js`, `sites/hub/hub-app.js`, `sites/hub/styles.css`
- Modify: `sites/hub/index.html`, `sites/hub/assistant.css`, `sites/hub/site.js` (wire `boot()`'s returned `trace` into `TraceFeed` and `MapSvg`)

**Interfaces:**
- Consumes: `HUB_PRESETS`, `CATEGORIES`, `COMMUNITY_META` from `./lib/catalog.js`; `HubState` from `./hub-state.js`; `formatInviteMessage` from `./lib/proposal.js`; `boot()` `{ engine, trace }` from `site.js`.
- Layout (§7.1, English UI, zero jargon like "Edge-Mediated Proposal Synthesis"):
  - **Left column ("My swap")**: searchable item dropdowns (offer + want) backed by `CATEGORIES`, 3 preset buttons (defaulting to `HUB_PRESETS[0]`), `"Only meet in public places"` rule toggle, and one stage-adaptive primary button:
    - `idle` → **"Find swap rings"** (populates `#ns-input` and clicks `#ns-send` with explicit prompt asking all 4 communities for open offers, then running `website_find_rings`; if Task 1 benchmarked >70 s, splits into `"Ask boards 1–2"` / `"Ask boards 3–4"`).
    - `gaps` → **"Ask agents to check"** (sends prompt naming the exact ≤2 gap edges with `offer_id`, `want_id`, and community network names, ≤140 chars each, then running `website_find_rings`).
    - `ring` → **"Create proposal"** (sends prompt asking to run `website_issue_proposal`).
    - `failed_prescreen` → **"Exclude & find another ring"** (calls `state.excludeMember(...)`, clears failed member, triggers fresh ring check).
    - `proposed` → disabled/status indicator (`"Waiting for confirmations (X/4)"`) plus secondary `"Exclude someone & re-search"` link.
    - `complete` → **"View pickup ticket"**.
  - **Center column**:
    - Prominent **Result Card** when `activeRing` is found (`"You can get your commuter bike"` + 4-step route + honest badge `"Pre-screen passed — waiting for member confirmation"`), pushing the SVG map beside/below as the `"Why this works"` explanation.
    - Before a ring is found: hero **SVG network map** (`map-svg.js`) showing Hub in the center, 4 community nodes arranged in a circle with their real `*.pages.dev` domains, 60 listing dots orbiting their communities, exact edges, **red dashed** broken edges with plain-English reason tooltips/labels, **amber solid** pre-screened edges, **green solid** member-confirmed edges, plus `"0 rings found"` counter badge at T=0.
    - Active community node pulses/highlights while its remote call span is running in `trace`.
  - **Right column**:
    - **Proposal Panel** (`proposal-panel.js`, visible in `proposed`/`complete`): 1 row per member with community domain, non-PII `contactChannel`, status pill (`Confirmed` / `Pending` / `Declined`), `"Copy message"` button, `"Mark declined / exclude"` button, manual backup `"Paste confirmation code"` input (in case a member sends the raw code instead of clicking the URL link), progress bar `X/4`. At `4/4`, renders the **Pickup Ticket** (place, time, 3-word phrase).
    - **Agent Activity Feed** (`trace-feed.js`): driven by `trace.addEventListener("event", ...)`, translating `remote_call`, `tool`, `sly_data_written`, `sly_data_accepted` events into plain-English entries (`"Asking Fixit Cafe..."`, `"Loaded 15 offers privately (not sent to AI model)"`, `"Pre-screen passed for Sam → Leo"`).
    - **Official Runtime Assistant Section** (`#agent-app` from `assistant-section.html`): free-text chat + official `⚙ AI model settings` (Otari / OpenRouter / manual key + Advanced settings).
  - **Honest status handling**: On load, check `location.hash` for `#confirm=...` and run `state.handleReturnCode(location.hash)`, showing a clear banner (success or integrity error) and clearing the hash via `history.replaceState` after processing so reloads stay clean.
  - **No runtime breaks**: All custom CSS scoped outside `#agent-app` or checked against `assistant.css` so chat, forms, choices, settings, consent card, and `.assistant-review` dialog remain readable and high-contrast.

- [ ] **Step 1: Create `map-svg.js`, `trace-feed.js`, `proposal-panel.js`, `hub-app.js`, and `styles.css`**
  - Keep every module focused, pure DOM/SVG (zero external frameworks, zero CDN scripts — satisfies spec strict CSP/no-third-party-scripts rule).
  - Escape all dynamic text via `textContent` / `createElement` / `createElementNS` (never raw `innerHTML` on data or URL strings, compatible with Trusted Types!).

- [ ] **Step 2: Update `sites/hub/index.html`, `assistant.css`, and `site.js` to wire UI + `trace` + `#confirm=` return links**
  - Verify Hub stays usable even if `boot()` fails (display graceful status in `#assistant-status`).
  - Run `node scripts/build.mjs`.

- [ ] **Step 3: Visually inspect Hub locally with `dev-serve.mjs` + Playwright screenshots (outside sandbox)**
  - Capture screenshots of: (a) initial T=0 state, (b) 60 listings loaded / `"0 rings"` / 2 red dashed edges, (c) pre-screen passed / amber edges / result card, (d) proposal panel / green confirmed edge / pickup ticket.
  - Verify there are no console errors, no overlapping labels on the SVG map, and `#ns-input`/`#ns-send`/`#ns-key`/`#ns-apply` all carry `data-agent-check`.

- [ ] **Step 4: Commit**
  - `git add sites/hub/`
  - `git commit -m "feat: add Hub 3-column UI, SVG network map, trace feed, and proposal panel"`

---

### Task 8: Full E2E Verification, Deployment & Day 9 Checkpoint

**Files:**
- Create: `scripts/verify-all.mjs`
- Create: `scripts/test-e2e.mjs`

**Interfaces:**
- Consumes: `scripts/dev-serve.mjs`, `scripts/mock-llm-router.mjs`, all 5 built sites under `sites/`.
- `scripts/verify-all.mjs`: runs `npm test`, `node scripts/build.mjs --check`, `check_partner.mjs` on all 4 community URLs (local or `--live`), and `check_site.mjs` on Hub (local `--local-site --scripted-only` or `--live`).
- `scripts/test-e2e.mjs`: Playwright script (supports `--local` with `dev-serve.mjs` + `mock-llm-router.mjs`, and `--live` using `page.route` interception so published manifests stay Otari!):
  1. **Happy path**: open Hub → click `"Find swap rings"` → allow 4 consent cards → assert 60 listing dots loaded, `"0 rings"`, 2 red dashed edges, **zero** model requests contain listing IDs/text (except minimal gap IDs in Turn 2's user-triggered request) → click `"Ask agents to check"` → allow 2 consent cards → assert 2 amber edges, `"Pre-screen passed"`, result card visible → click `"Create proposal"` → verify confirmation dialog opens and lists ring details → confirm → assert proposal panel shows `1/4` → open Maya's `confirm.html#proposal=...` URL in a new tab on Maple's origin → assert distinct amber branding & `termsHash` → click **Confirm swap** → capture `#confirm=...` return link → open return link on Hub origin → assert progress `2/4` and Maya's edge is green → confirm remaining 2 members → assert `4/4` and pickup ticket with 3-word phrase!
  2. **Failure / Exclude / Backup ring path**: reset state → load 4 communities → on Turn 2 script `fixit_swap_desk` to submit `verdict: "fail"` (or decline Maya) → assert edge stays red with `"Pre-screen did not pass"` and button switches to `"Exclude & find another ring"` → click button → exclude `maple-01` → assert backup-ring gaps through `tool-library` appear.

- [ ] **Step 1: Implement `scripts/verify-all.mjs` and `scripts/test-e2e.mjs`**

- [ ] **Step 2: Run full local verification suite (outside sandbox for Chrome)**
  - Run `node scripts/verify-all.mjs` (unit tests + build check + 4 local `check_partner.mjs` + local `check_site.mjs --local-site --scripted-only`).
  - Expected: all unit tests PASS, 4× `check_partner.mjs` zero ERROR, Hub `check_site.mjs` `Result: PASS` (`P1/P3/P4/P5/P6` PASS).
  - Run `node scripts/test-e2e.mjs --local`.
  - Expected: both Happy path and Failure/Exclude/Backup ring pass with `leaksOfferText: false` on every Turn 1 model request and zero page errors.

- [ ] **Step 3: Deploy all 5 sites & run live verification (Day 9 Checkpoint)**
  - Ask user before `git push`; run `node scripts/deploy.mjs`.
  - Run `node scripts/verify-all.mjs --live` → Hub `check_site.mjs https://kula-hub.pages.dev/` `Result: PASS`, 4× `check_partner.mjs` zero ERROR.
  - Run `node scripts/test-e2e.mjs --live` (intercepting only `/chat/completions` via `page.route` so real HTTPS cross-origin bridges execute).
  - Run one full live **real-key** end-to-end walkthrough with the user's key (Otari `alibaba/qwen3.8-flash` preferred, or AI Studio/OpenRouter) verifying actual LLM tool calls, Turn 1 timing < 90 s, and Turn 2 `submit_prescreen` judgment!
  - **Day 9 Gate**: Confirm main ring works end-to-end live. If not, cut all P1 items and the backup-ring demo; stabilize main ring first.

- [ ] **Step 4: Commit**
  - `git add scripts/verify-all.mjs scripts/test-e2e.mjs`
  - `git commit -m "test: add Playwright E2E and full verification runner"`

---

### Task 9: Documentation, Ecosystem PR & Submission Prep (Freeze at Day 12)

**Files:**
- Create: `README.md`
- Create: `docs/submission-checklist.md` (facts & outline ONLY — zero drafted Devpost prose or video narration, per contest rules!)

- [ ] **Step 1: Write `README.md`**
  - Project summary, architecture diagram (Mermaid or text), 5 live URLs, local dev commands (`npm test`, `npm run build`, `node scripts/dev-serve.mjs`), note that messages & read page data go to the visitor's chosen LLM provider (and instruct local key testers to delete saved setup + close tab), community onboarding link (`templates/community/README.md`), honest boundaries (`pre-screen != agreement`, `termsHash` integrity-only, star topology).

- [ ] **Step 2: Cross-browser & incognito verification checklist (Day 13–17)**
  - Verify live Hub + `confirm.html` return links in Chrome, Firefox, and Safari (including incognito session).
  - Verify `CONFORMANCE_OTARI_API_KEY=<key> node $AGENTIC_WEB_DIR/conformance/check_site.mjs https://kula-hub.pages.dev/` (if user supplies an Otari key) passes `P2 page.model` as well.

- [ ] **Step 3: Prepare `docs/submission-checklist.md` & external PR instructions**
  - Draft facts-only outline for the user's **<2 min video** (0–15 s student pain point, 15–45 s 60 listings → `"0 rings"` → 2 red lines → amber pre-screen → result card, 45–90 s proposal → Maya's community confirm page → green `2/4`, 90–120 s community template + PR onboarding).
  - Draft facts-only bullets for the user's **Devpost write-up** (relationship to Babak's `agent-commerce-demo`, `sly_data` keeping listings out of LLM context, kidney-exchange analogy notes from `docs/notes/idea-origins.md`, honest boundaries, Otari feedback prompt reminder).
  - Verify GitHub repo is Public with `LICENSE`, prepare entry snippet for PR to `cognizant-ai-labs/agentic-web/docs/agentic_websites.md` (ask user before opening PR / pushing).
  - Internal submission deadline: **2027-01-11 18:00 GMT+8** (6-hour buffer before 2027-01-12 00:00).

- [ ] **Step 4: Commit**
  - `git add README.md docs/submission-checklist.md`
  - `git commit -m "docs: add README and submission fact checklist"`

---

## Gated P1 Backlog (Only After Day 9 Checkpoint Passes)

1. **Replay mode (real recorded trace)**: save one sanitized real-key `trace.export()` JSON under `sites/hub/demo-trace.json`; add `"Watch demo replay"` button that animates `MapSvg` and `TraceFeed` with a persistent `"REPLAY — no model called"` banner.
2. **Seeded random network generator**: deterministic PRNG generating alternate 60-listing graphs in memory to prove the ring engine is not hardcoded to the demo data.
3. **External community URL feasibility check**: confirm whether runtime permits adding an origin not hardcoded in `allowed_peers`; if not, keep PR registration as the documented path.
4. **API format adapter (lowest priority)**: only if time permits and without touching protected Stage 1 runtime strings; note maintenance cost of diverging from upstream `runtime/`.

---

## Self-Review Check

- **Spec coverage**: §1.1/§8 Devpost & video facts → Task 9; §2/§3 Stage 1/runtime/`sly_data`/`data-agent-check`/Bot Fight Mode/Otari → Global Constraints + Tasks 1, 5, 6, 8; §5 5 sites/60 listings/2 gaps/backup ring → Tasks 4, 5, 8; §6 community actions/Hub actions/runtime integration → Tasks 5, 6, 7; §7 3-column UI/colors/phases 0–5b/confirm.html/localStorage → Tasks 3, 6, 7, 8; §9 P0 items 1–8 → Tasks 1–9 (P1 gated); §10 Day 1–2 online verification first → Task 1.
- **Type consistency**: `Listing`, `PrescreenRecord`, `Cycle`, `GapEdge`, `RingResult`, `Proposal`, `HUB_PRESETS`, `COMMUNITY_META`, `offers_<community>`, `prescreen_<community>`, `proposal_id` match across Tasks 2–8.
- **Review Focus**: All 5 uncovered failure modes are explicitly pinned to unit/E2E tests in Tasks 2, 3, 4, 5, 6, 8.
- **Proportion**: Plan focuses strictly on decisions, file layout, interfaces, and checkable assertions — no transcribed implementation bodies.

---

## Round 1 & 2 Audit Amendments (Authoritative Overrides)

1. **Community `availability` & `slyData.writes`**: `site-actions.js` registers `availability: "local-only"` (`callerOrigins: []`); `bridge/bridge-actions.js` registers `availability: "bridge"`, `callerOrigins: ["*"]`. Both share `shared/community-actions.js` (with explicit `listingsUrl`) and declare `slyData: { reads: [], writes: ["offers_<c>"] }` on `list_open_offers` and `writes: ["prescreen_<c>"]` on `submit_prescreen` (stored as an array).
2. **`submit_prescreen` schema & `fail` verdict**: No `pattern` keyword in `inputSchema` (runtime rejects it; use `minLength: 1, maxLength: 48` + regex check in `execute()`). Require `clause_id` in `offer.concessions` only when `verdict === "pass"`; allow `""` / `null` when `verdict === "fail"`.
3. **64 KB `cloneData` cap**: Enforce combined JSON of all 60 listings + prescreens `< 44,000` bytes in `tests/dataset.test.mjs`.
4. **Local vs Live isolation**: `sites/` on disk always stays on `https://kula-*.pages.dev` + Otari. Local E2E/visual runs stage rewritten copies in scratch (`local-sites/`), rewriting all 5 origins across `.hocon`, manifest, `listings.json`, and `lib/catalog.js`. `confirm.js` maps `localhost`/`127.0.0.1` → `http://127.0.0.1:8080`, else `https://kula-hub.pages.dev`. Playwright mocks intercept `https://api.otari.ai/api/v1/**` (`OPTIONS -> 204`, `GET /models`, `POST /chat/completions`) via `scripts/mock-llm-script.mjs` (no standalone mock HTTP server).
5. **`termsHash` & UTF-8 fragment**: `buildProposal()` builds canonical truncated `legs` (`text <= 60`, `termsSummary <= 100`, omitting `communityOrigin`, `contactChannel`, `status`) BEFORE SHA-256 hashing and embeds the exact same canonical `legs` in `#proposal=` via `TextEncoder`/`TextDecoder` UTF-8 base64url. `pickupPhrase` stays Hub-only.
6. **`policy_gap` & prescreen cache**: `policy_gap` triggers ONLY when one endpoint has `rules.publicSpotOnly === true` (`"you"`) and the other has `handoff === "doorstep_pickup"`. Any `youConfig` edit purges cached prescreens touching `"you"`. `find_rings` exposes optional-only params (`offer_category/tag`, `want_category/tag`, `public_spot_only`) synced back to `HubState.youConfig`. `kula_hub.hocon` forbids calling `website_find_rings` in the same LLM step as community partner tools.
7. **`data-agent-check`**: Mark ONLY `#ns-input` (`input`) and `#ns-send` (`send`) so `#ns-key`/`#ns-apply` keep `saveReference()`.
8. **Cross-tab `localStorage`, failure transitions & edge states**: Persist `Proposal`, `ringSnapshot`, and `kula:activeProposalId` in `localStorage`; listen to `storage` + `hashchange`. Track `pendingGapChecks` + `TraceBus` (`consent` declined, `remote_fetch`/`remote_call` error, `run` end) so silent omissions / declines flip cleanly to `stage: "failed_prescreen"`. Add `stage: "none"` (`"Clear exclusions"`), cold-RAM Tab B exclude handling, Phase 0 no-key guard, `isTurnRunning` lock, `"New chat"` sync, 48h indicator, and `"Exact match"` label when `activeRing.isRepaired === false`.
9. **Backup-ring E2E**: Script `maple_swap_desk` (`maple-01` Maya) to fail/decline so excluding `maple-01` cleanly surfaces the `tool-library` backup ring. Test all 3 Hub presets in `dataset.test.mjs`.
10. **Frontend craft (`jl-emil-design-eng` + `jl-impeccable` Operate mode) & lean tests (`jl-test-philosophy`)**: Warm campus-paper palette (`#FBF9F5` / `#FFFFFF` / `#F3EFE7` / `#1E3A5F`), Center-promoted Result Card + Proposal Panel above compact SVG map, non-color redundancy on red/amber/green, 150–250ms interruptible transitions + `prefers-reduced-motion`, distinct 4 community `confirm.html` identities, scoped `.kula-*` CSS; drop TDD ceremony & `runtime-sha256.json`, keep ~16 high-leverage behavioral/invariant tests with zero UI copy assertions.
11. **Execution mode**: Inline single-agent (`jl-ponytail` full), Cloudflare Pages hosting.
