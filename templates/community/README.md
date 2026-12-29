# Kula community board template

A board publishes its own listings and runs its own assistant and reply page. Visitors can browse and filter listings without an API key. Joining the Hub also requires registration by its maintainer.

## 1. Copy the board

Copy this directory, including `lib/`, `bridge/` and `_headers`, into a new static site. Choose a unique lowercase key such as `oak` and a unique network name such as `oak_swap_desk`. Keep names short so that a consent card can show both listing IDs and the check.

## 2. Set the board identity and listings

| File | Change for the example board |
| --- | --- |
| `listings.json` | Set `community` to `oak`, publish the board name and HTTPS origin, and replace the sample listing. |
| `index.html`, `confirm.html` | Set the page titles and board labels. Set `data-community="oak"` on the listing container in `index.html`. |
| `site-actions.js`, `bridge/bridge-actions.js`, `confirm.js` | Use the same `oak` key in both action registrations and in `startConfirmation`. |
| `community_swap_desk.hocon` | Rename the file to `oak_swap_desk.hocon`, update the site name and allow only `offers_oak` and `prescreen_oak` upstream. |
| `agent-manifest.json`, `links.json`, `_headers` | Replace every occurrence of `community_swap_desk` with `oak_swap_desk` and update the manifest brand. |

Use unique listing IDs such as `oak-01`, catalog pairs from `lib/catalog.js`, a handoff of `public_spot` or `doorstep_pickup`, and an expiry date in `YYYY-MM-DD` format. Keep clause IDs stable within each listing. List a public board handle as the contact channel. Leave out email addresses, phone numbers and street addresses.

The JSON is public. A pre-screen can send the listing ID, offer tag, pickup method and published clauses to the visitor's model. Restricting `CALLERS` in `bridge/bridge-actions.js` to `["https://kula-hub.pages.dev"]` limits access through that bridge. The default is `["*"]`.

## 3. Build and publish the board

Use Node.js 22+ and set `AGENTIC_WEB_DIR` to your [agentic-web checkout](https://github.com/cognizant-ai-labs/agentic-web). From the new site directory, run the following for the example network. Copy the runtime once into a new directory.

```bash
tools="$AGENTIC_WEB_DIR/skills/agentify-website"
cp -R "$tools/runtime" ./runtime
node "$tools/scripts/build_network.mjs" oak_swap_desk.hocon --manifest agent-manifest.json
```

Publish the directory at the root of your HTTPS origin. Preserve the CORS and sandbox-worker headers in `_headers`, configuring equivalent headers on hosts that ignore this file. Check the deployed network with your own origin in place of the example.

```bash
node "$tools/scripts/check_partner.mjs" https://oak.example.org/oak_swap_desk --origin https://kula-hub.pages.dev
```

## 4. Register with Kula Hub

Open a pull request with the network URL and the result of the partner check. In the Kula repository, the maintainer updates these files.

- Add a `COMMUNITY_META` entry in `shared/catalog.js` following the existing entries. The map places the board automatically.
- Add the exact HTTPS origin to `allowed_peers` in `sites/hub/agent-manifest.json` and the expected list in `tests/site-config.test.mjs`.
- In `sites/hub/kula_hub.hocon`, add the network URL to the broker's tools and `link_labels`, name the new tool in the instructions and add `offers_oak` and `prescreen_oak` to `allow.from_downstream.sly_data`.
- Run `npm run build`, `npm test` and `npm run build:check` in the Kula root. Include generated network files and shared library copies in the change.

The Hub offers a board selector when the roster exceeds four. Each visitor message can call up to four boards once each. Test a search with the new board selected in place of another board.

Invitations contain the group's display names, items and terms. Members send response codes through their existing community chat. Verify who sent the reply there. The short terms reference only detects accidental edits.
