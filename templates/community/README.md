# Kula Community Swap Board Template

Turn any local swap group, dorm move-out board, repair clinic, or tool library into a Kula Open Agentic Web node in 4 steps.

## 4 Steps to Join the Kula Network

1. **Copy this folder** (`templates/community/`) to your own static site directory or repo.
2. **Edit `listings.json`** with your community's public offers, wants, handoff preferences (`public_spot` or `doorstep_pickup`), published flexibility clauses (`{ id, text }`), and non-PII contact channels (e.g. `"Oak Dorm chat @Alex"` — never emails, phones, or street addresses). Update the brand name, `community` key, and URLs in `agent-manifest.json`, `community_swap_desk.hocon`, `site-actions.js`, and `bridge/bridge-actions.js`.
3. **Copy `runtime/`, build, and deploy** to any HTTPS static host (Cloudflare Pages recommended; keep `_headers` for CORS and `/runtime/sandbox-worker.js` CSP, and leave Bot Fight Mode off):
   ```bash
   cp -R <agentic-web>/skills/agentify-website/runtime ./runtime
   node <agentic-web>/skills/agentify-website/scripts/build_network.mjs community_swap_desk.hocon --manifest agent-manifest.json
   ```
   (If working inside the Kula monorepo, you can copy `shared/runtime/` directly.) Optionally tighten `callerOrigins` in `bridge/bridge-actions.js` from `["*"]` to `["https://kula-hub.pages.dev"]` if you only want Kula Hub to query your board.
4. **Register with Kula Hub via Pull Request**: Because Kula Hub uses `peer_policy.mode: "closed"` with an explicit origin allowlist, open a PR to the Kula repo adding your board to:
   - `shared/catalog.js` (`COMMUNITY_META` — automatically registers `offers_<key>` / `prescreen_<key>` in `site-actions.js`)
   - `sites/hub/agent-manifest.json` (`allowed_peers`)
   - `sites/hub/kula_hub.hocon` (`tools`, `link_labels`, `allow.from_downstream.sly_data`, and board list in instructions)
   - `sites/hub/map-svg.js` (`NODE_POS` coordinates)

   Once merged and deployed, Kula Hub visitors can include your board in multi-party ring searches.

## Privacy & Honesty Notes

- Offers and validated pre-screens travel privately via `sly_data` and are not placed in LLM prompts.
- Visitors' chat messages and tool results are sent to whichever LLM provider they select in **AI model settings**.
- `confirm.html` uses a 12-character SHA-256 verification code only to detect accidental edits to proposal terms — it does not prove identity. Confirm identities in your existing community channel and use the Hub's 3-word pickup phrase when meeting in person.
