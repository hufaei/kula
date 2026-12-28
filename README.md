# Kula

> **Kula Ring**: a browser-native multi-party swap network built on the [Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) runtime.

## Why Kula

Swap liquidity breaks down because listings are scattered across separate dorm boards, neighborhood Buy Nothing groups, and local repair clinics — and two-way trades rarely match. Like paired kidney exchange, multi-party rings unlock trades that no single person can spot by hand.

Kula extends the design philosophy of `babakatwork/agent-commerce-demo` (bilateral Nash bargaining with deterministic math and a trusted broker) to **decentralized, browser-edge multi-party barter with zero currency**: deterministic code finds cycles across independent static boards, while each community's own LLM handles only semantic judgment and conditional terms. The listing schema and ring engine are domain-agnostic — the same protocol applies to time banks, dorm room swaps, and shift trades. Visitors can pick any custom item pair in the left panel (not just the 3 presets) to verify rings are computed live on the 60-listing graph.

## Live Network (Cloudflare Pages)

| Site | URL | Network | Role |
| --- | --- | --- | --- |
| **Kula Hub** | `https://kula-hub.pages.dev` | `kula_hub` (`ring_broker`) | Organizer UI, SVG network map, deterministic ring finder, proposal panel |
| **Maple Hall Move-Out Board** | `https://kula-maple-hall.pages.dev` | `maple_swap_desk` (`swap_desk`) | North Campus student move-out listings |
| **Riverside Buy Nothing** | `https://kula-riverside.pages.dev` | `riverside_swap_desk` (`swap_desk`) | Neighborhood mutual-aid listings |
| **Fixit Cafe Repair Volunteers** | `https://kula-fixit-cafe.pages.dev` | `fixit_swap_desk` (`swap_desk`) | Saturday repair clinic volunteers |
| **Oak Street Tool Library** | `https://kula-tool-library.pages.dev` | `tool_library_swap_desk` (`swap_desk`) | Shared tool lending shelf |

## Architecture

- **Zero backend, zero bundler, zero runtime npm dependencies.** All 5 sites are pure static HTML/CSS/ESM bundles using the unmodified official `runtime/` copied from `cognizant-ai-labs/agentic-web`.
- **Private data plane (`sly_data`)**: Community bridges (`bridge/bridge-actions.js`) expose read-only `list_open_offers`, `check_concession`, and `submit_prescreen`. Structured offers (`offers_<community>`) and validated pre-screens (`prescreen_<community>`) flow from community origin → Hub's `find_rings` without ever entering LLM request bodies.
- **Deterministic matching, bounded LLM**: `shared/ring-engine.js` finds all simple cycles (`length <= 4`) through the visitor and identifies at most 2 repairable gaps (`semantic_gap` or `policy_gap`). Community LLMs judge natural-language compatibility and record structured verdicts via `submit_prescreen`, which validates `offer_id` and `clause_id` in code before any map edge changes color.
- **Honest trust boundaries**:
  - A passing community check is labeled **"Pre-screen passed — not yet confirmed by members"** (amber), never "agreed".
  - Creating a proposal (`issue_proposal`, `effect: "irreversible"`) always opens the browser's confirmation dialog first.
  - Each invited member confirms on **their own community's `confirm.html`** and sends back a star-topology `#confirm=` link. `termsHash` (12-char SHA-256 over canonical legs) detects accidental edits only — it does not prove identity. Real-world verification relies on existing community channels and the 3-word pickup phrase shown once all members confirm.
  - Visitor messages and summaries read by the assistant go to the LLM provider selected in **AI model settings** (default router: Mozilla Otari `https://api.otari.ai/api/v1`, model `alibaba/qwen3.8-flash`).

## Repository Layout

```text
shared/
  runtime/                # Verbatim copy of official agentic-web runtime/ (unmodified)
  catalog.js              # Domain-agnostic categories, tags, handoff enums, presets
  ring-engine.js          # Pure deterministic cycle & gap finder
  proposal.js             # Canonical proposal payload, SHA-256 termsHash, UTF-8 fragment codec
  community-actions.js    # Shared community board read & pre-screen validation handlers
templates/
  community/              # Reusable 4-step community site template
sites/
  hub/                    # Kula Hub (kula-hub.pages.dev)
  maple/                  # Maple Hall (kula-maple-hall.pages.dev)
  riverside/              # Riverside (kula-riverside.pages.dev)
  fixit/                  # Fixit Cafe (kula-fixit-cafe.pages.dev)
  tool-library/           # Oak Street Tool Library (kula-tool-library.pages.dev)
scripts/
  build.mjs               # Syncs runtime & shared libs, writes _headers, runs build_network.mjs
  dev-serve.mjs           # Serves all 5 sites on distinct loopback hostnames/ports
  verify-all.mjs          # Unit tests + build check + 4x check_partner.mjs + Hub check_site.mjs
  test-e2e.mjs            # Zero-cost Playwright E2E (happy path + failure/exclude/backup ring)
  deploy.mjs              # Deploys all 5 sites to Cloudflare Pages via Wrangler
tests/                    # Node 22+ built-in behavioral & invariant test suite
```

## Local Development & Verification

Requires **Node.js 22+** and Chrome/Chromium (for Stage 1 / Playwright checks).

```bash
# Run unit & invariant tests (offline, zero cost)
npm test

# Rebuild networks and verify runtime/shared/header parity (requires AGENTIC_WEB_DIR)
npm run build
npm run build:check

# Serve all 5 sites locally with local-origin rewriting for interactive testing
node scripts/dev-serve.mjs --local

# Run full Stage 1 conformance (4x check_partner.mjs + Hub check_site.mjs)
npm run verify
node scripts/verify-all.mjs --live
```

> **Local API key note**: If you test locally with your own key on `127.0.0.1` / `localhost`, use a low-spending-limit key. Afterwards open **⚙ AI model settings → Advanced settings → Delete setup** and close the browser tab.

## Adding a New Community Board

See [templates/community/README.md](templates/community/README.md) for the 4-step guide (copy template, fill `listings.json`, deploy static site, open a PR registering your HTTPS origin in Kula Hub's `allowed_peers` and `kula_hub.hocon`).

## License

[MIT](LICENSE)
