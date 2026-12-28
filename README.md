<div align="center">
  <a href="https://kula-hub.pages.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/kula-mark-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/kula-mark-light.svg" />
      <img src="docs/assets/kula-mark-light.svg" alt="Kula logo" width="76" height="76" />
    </picture>
  </a>

  <h1>Kula</h1>

  <p>
    <strong>Browser-native multi-party barter on the Open Agentic Web.</strong><br />
    Deterministic swap-ring matching in your browser, bounded LLM pre-screening across independent community boards, zero backend, zero currency.
  </p>

  <p>
    <a href="https://kula-hub.pages.dev"><strong>Live Hub</strong></a>
    &nbsp;·&nbsp;
    <a href="#live-network">Community Boards</a>
    &nbsp;·&nbsp;
    <a href="#try-it-live">Try It Live</a>
    &nbsp;·&nbsp;
    <a href="#how-it-works">How It Works</a>
    &nbsp;·&nbsp;
    <a href="#add-your-own-community-board">Add a Board</a>
  </p>

  <p>
    <a href="https://github.com/hufaei/kula/actions/workflows/deploy.yml"><img src="https://github.com/hufaei/kula/actions/workflows/deploy.yml/badge.svg" alt="Deploy Kula Sites" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413.svg" alt="MIT License" /></a>
    <a href="https://github.com/cognizant-ai-labs/agentic-web"><img src="https://img.shields.io/badge/Open_Agentic_Web-static_runtime-C85A17.svg" alt="Open Agentic Web" /></a>
    <img src="https://img.shields.io/badge/node-%3E%3D22-157a3e.svg" alt="Node.js 22+" />
  </p>

  <br />

  <a href="https://kula-hub.pages.dev">
    <img src="docs/assets/hero-ring.png" alt="Kula Hub showing a 4-party pre-screened swap ring across three community boards" width="100%" />
  </a>
</div>

---

## Why Kula

Local swap liquidity breaks down when listings are scattered across separate dorm boards, neighborhood Buy Nothing groups, and community repair clinics — and two-way trades rarely match. Like paired kidney exchange and the anthropological **Kula Ring**, multi-party cycles unlock trades that no single person can spot by hand.

Kula extends the design philosophy of `babakatwork/agent-commerce-demo` (deterministic math paired with bounded agent negotiation) to **decentralized, browser-edge multi-party barter**: deterministic code computes cycles across independent static websites, while each community's own LLM handles only semantic judgment and conditional terms. The listing schema and cycle solver are domain-agnostic — the same protocol works for time banks, dorm room swaps, and shift trades.

## Live Network

All five sites are deployed as independent static origins on Cloudflare Pages. Each community board publishes its own CORS-enabled Open Agentic Web manifest, listings, standalone swap desk UI, and independent `confirm.html` sign-off page.

| Site | Live URL | Network | Role |
| --- | --- | --- | --- |
| **Kula Hub** | [kula-hub.pages.dev](https://kula-hub.pages.dev) | `kula_hub` (`ring_broker`) | Organizer UI, interactive swap-network map, deterministic ring solver, proposal panel |
| **Maple Hall Move-Out Board** | [kula-maple-hall.pages.dev](https://kula-maple-hall.pages.dev) | `maple_swap_desk` (`swap_desk`) | North Campus student move-out listings + member `confirm.html` |
| **Riverside Buy Nothing** | [kula-riverside.pages.dev](https://kula-riverside.pages.dev) | `riverside_swap_desk` (`swap_desk`) | Neighborhood mutual-aid listings + member `confirm.html` |
| **Fixit Cafe Repair Volunteers** | [kula-fixit-cafe.pages.dev](https://kula-fixit-cafe.pages.dev) | `fixit_swap_desk` (`swap_desk`) | Saturday repair clinic volunteers + member `confirm.html` |
| **Oak Street Tool Library** | [kula-tool-library.pages.dev](https://kula-tool-library.pages.dev) | `tool_library_swap_desk` (`swap_desk`) | Shared tool lending shelf + backup ring node |

## Try It Live

1. **Add a BYOK key** — Open [kula-hub.pages.dev](https://kula-hub.pages.dev), click **Assistant → ⚙ AI model settings**, enter your API key (default router: Mozilla Otari `https://api.otari.ai/api/v1`, model `alibaba/qwen3.8-flash`), and click **Save and start**.
2. **Pull 60 listings locally (Turn 1)** — Keep the default **Have / Want** (`24-inch desktop monitor → Commuter bike`), pick another case under **Examples ▾**, or type any custom free-text pair, then click **Find swap rings →**. Approve the four board consent cards: 60 listings load into your browser via `sly_data` with **0 listings sent to the LLM**, surfacing `2` repairable gaps (`Sam → Leo` flexibility gap and `Maya → You` public-meetup policy gap).
3. **Pre-screen only the gaps (Turn 2)** — Click **Ask 2 boards →**. Only Fixit Cafe and Maple Hall evaluate their published flexibility clauses via `submit_prescreen`, turning the candidate ring amber (**Pre-screened · Not confirmed**).
4. **Confirm across origins (Turn 3)** — Click **Create proposal →** and approve the browser's irreversible confirmation dialog. Open any invited member's link on their own community origin (such as `kula-maple-hall.pages.dev/confirm.html`), click **Confirm swap**, and return to the Hub to watch the ring turn green (`4/4 confirmed` unlocks the 3-word **Kula Handoff Pass**). You can also click any member node on the map and choose **Exclude** to reroute through Oak Street Tool Library.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/gaps-local.png" alt="Turn 1 local-only ring detection showing 60 offers and 2 repairable gaps" />
      <br /><sub><strong>Turn 1:</strong> 60 offers loaded privately via <code>sly_data</code>; 2 dashed red gaps</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/confirm-cross-origin.png" alt="Cross-origin member confirmation page hosted on kula-maple-hall.pages.dev" />
      <br /><sub><strong>Cross-Origin Sign-Off:</strong> Member confirms on their own board's <code>confirm.html</code></sub>
    </td>
  </tr>
</table>

> **BYOK key safety**: Your API key is sent only to the LLM router selected in **AI model settings**. Both the Hub and all four community sites enforce a **3-day automatic expiry**, an optional **Clear key on close** toggle, and a one-click **Forget key** button in the Assistant drawer.

## How It Works

```mermaid
flowchart LR
  subgraph Boards["4 Independent Community Origins (*.pages.dev)"]
    B1["listings.json + bridge-actions.js<br/>list_open_offers · check_concession · submit_prescreen"]
    B2["Community swap_desk LLM<br/>bounded gap & flexibility check"]
    B3["Independent confirm.html<br/>human sign-off on member's own origin"]
  end

  subgraph Hub["Kula Hub (Visitor Browser — kula-hub.pages.dev)"]
    S["Private sly_data plane<br/>offers_* · prescreen_* (0 listings to LLM)"]
    R["shared/ring-engine.js<br/>deterministic cycles (len <= 4) + gaps"]
    A["ring_broker LLM<br/>gap prompts (<140 chars) + free-text mapping"]
    P["issue_proposal (P4 dialog)<br/>#proposal= links + 4/4 Handoff Pass"]
  end

  B1 -- "sly_data (private)" --> S --> R
  R -- "at most 2 gaps" --> A
  A -- "consent-gated (<140 chars)" --> B2
  B2 -- "code-validated submit_prescreen" --> S
  R -- "active ring" --> P
  P -- "star-topology #proposal=" --> B3
  B3 -- "#confirm= return link" --> P
```

### Architecture & Honest Trust Boundaries

- **Zero backend, zero bundler, zero runtime npm dependencies** — Pure static HTML/CSS/ESM bundles using the unmodified official `runtime/` from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web).
- **Private data plane (`sly_data`)** — Community bridges return `offers_<community>` and validated `prescreen_<community>` directly to the Hub's `find_rings` action via explicit allowlists in `kula_hub.hocon`, keeping raw listing text out of LLM request bodies.
- **Deterministic matching, code-validated pre-screens** — `shared/ring-engine.js` computes all simple cycles (`length <= 4`) through the visitor. Community agents must call `submit_prescreen`, which validates `offer_id`, `clause_id`, and `want_id` in code before any edge changes state.
- **Pre-screened is never "agreed"** — Passing community checks are rendered in amber (**Pre-screened · Not confirmed**); green edges and the 3-word pickup pass appear only after human sign-off on each member's own `confirm.html`.
- **Integrity vs. identity** — `termsHash` (12-char SHA-256 over canonical swap legs) detects accidental edits to proposal terms only; it does not prove identity. Real-world verification relies on existing community channels and the 3-word pickup phrase.
- **Closed peer policy & call budget** — Kula Hub uses `peer_policy.mode: "closed"` with an explicit HTTPS `allowed_peers` list and caps partner calls at 4 per visitor turn (at most 1 per board).

## Add Your Own Community Board

Any dorm board, neighborhood swap group, repair cafe, or tool library can join the network as a static site in 4 steps — copy `templates/community/`, fill in `listings.json`, deploy to any HTTPS static host, and open a PR registering your origin in Kula Hub's allowlist.

See the full walkthrough in **[templates/community/README.md](templates/community/README.md)**.

## Local Development & Verification

Requires **Node.js 22+** and Chrome/Chromium (for Stage 1 conformance and Playwright E2E tests).

```bash
# Unit & dataset invariant tests (16 tests, offline, zero cost)
npm test

# Serve all 5 sites locally on distinct loopback origins (127.0.0.1:8080 + localhost:8081..8084)
npm run dev

# Sync runtime/shared libs/headers and verify zero drift (requires AGENTIC_WEB_DIR)
npm run build
npm run build:check

# Local Stage 1 conformance (4x check_partner.mjs + Hub check_site.mjs)
npm run verify
```

<details>
<summary><strong>Live verification, Playwright E2E &amp; Cloudflare Pages deployment</strong></summary>

Set `AGENTIC_WEB_DIR` to your local clone of `cognizant-ai-labs/agentic-web` for conformance scripts, and install `playwright-core` (or set `PLAYWRIGHT_CORE_DIR`) for browser E2E runs:

```bash
# Full Stage 1 conformance against live Cloudflare Pages
# (set CONFORMANCE_OTARI_API_KEY to also exercise live P2 real-model check)
node scripts/verify-all.mjs --live

# Zero-cost Playwright E2E (happy path, zero-leak assertion, cross-origin confirm, fail -> exclude -> backup ring)
node scripts/test-e2e.mjs --local
node scripts/test-e2e.mjs --live

# Deploy all 5 static sites to Cloudflare Pages via Wrangler v4
# (also automated on pushes to main via .github/workflows/deploy.yml)
npm run deploy
```

</details>

<details>
<summary><strong>Repository layout</strong></summary>

```text
.github/workflows/
  deploy.yml              # CI test + automatic Cloudflare Pages deploy for all 5 sites
shared/
  runtime/                # Verbatim copy of official agentic-web runtime/ (unmodified)
  catalog.js              # Domain-agnostic categories, tags, handoff enums, presets
  ring-engine.js          # Pure deterministic cycle & gap finder
  proposal.js             # Canonical proposal payload, SHA-256 termsHash, UTF-8 fragment codec
  community-actions.js    # Shared community board read & pre-screen validation handlers
templates/
  community/              # Reusable 4-step static community site template
sites/
  hub/                    # Kula Hub (kula-hub.pages.dev) — hub-app.js, map-svg.js, proposal-panel.js
  maple/                  # Maple Hall (kula-maple-hall.pages.dev) + confirm.html
  riverside/              # Riverside (kula-riverside.pages.dev) + confirm.html
  fixit/                  # Fixit Cafe (kula-fixit-cafe.pages.dev) + confirm.html
  tool-library/           # Oak Street Tool Library (kula-tool-library.pages.dev) + confirm.html
scripts/
  build.mjs               # Syncs runtime & shared libs, writes _headers, runs build_network.mjs
  dev-serve.mjs           # Serves all 5 sites on distinct loopback hostnames/ports
  verify-all.mjs          # Unit tests + build check + 4x check_partner.mjs + Hub check_site.mjs
  test-e2e.mjs            # Playwright E2E suite (--local / --live)
  deploy.mjs              # Deploys all 5 sites to Cloudflare Pages via pinned Wrangler v4
tests/                    # Node 22+ built-in behavioral & invariant test suite
docs/
  assets/                 # Light/dark brand SVGs & live product screenshots
  superpowers/specs/      # System design specification
```

</details>

## Documentation & License

- **Design Specification**: [docs/superpowers/specs/2026-12-25-kula-design.md](docs/superpowers/specs/2026-12-25-kula-design.md)
- **Community Node Template**: [templates/community/README.md](templates/community/README.md)
- **License**: [MIT](LICENSE)
