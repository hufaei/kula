# Start a community swap board

From a Kula checkout with Node.js 22 or later, run this command to try a board with a fictional listing.

```sh
npm run create-board -- --key oak --name "Oak Exchange" --origin https://oak.example.org
```

The command creates `./oak/` with the listing page, board assistant, invitation reply page, network, bridge, browser runtime and hosting headers. It works offline without an install or API key. It leaves the Hub unchanged. Replace the example origin with an HTTPS origin you control before publishing.

| Option | What to supply |
| --- | --- |
| `--key` | An unused community key. Start with a lowercase letter, then use lowercase letters, digits or underscores. Maximum 20 characters. The key `oak` creates the network `oak_swap_desk`. |
| `--name` | A public display name up to 80 characters. |
| `--origin` | A separate HTTPS origin such as `https://oak.example.org`, with no subdirectory, login, query or fragment. Avoid `mcp` as a hostname label because the runtime treats it as an MCP server. |
| `--listings` | Optional path to a public JSON file. Omit it to try the sample. |
| `--out` | Optional new directory. The default is the community key. Existing files and directories are never replaced. |

## Publish your own offers

Copy the generated `oak/listings.json` to a working file outside the publish directory and edit the listings. Keep its identity fields aligned with the command. You can also supply just a JSON array like this fictional example.

```json
[
  {
    "id": "oak-01",
    "member": "Sample member",
    "offer": { "category": "bike", "tag": "commuter_bike", "text": "Seven-speed commuter bike." },
    "want": { "category": "camera", "tag": "film_camera", "text": "Working 35mm film camera." },
    "handoff": "doorstep_pickup",
    "concessions": [
      { "id": "plaza", "text": "I can meet at the public library plaza on Saturday." }
    ],
    "contact_channel": "Board chat @sample",
    "expiresAt": "2030-12-31"
  }
]
```

**Everything in the generated directory is public.** Get each member’s approval and use a display name and public group handle. Leave out email, phone, street address and private notes. The command rejects unexpected listing fields and some email and phone patterns. Review all text yourself, including the conditions.

- Give each listing a unique ID starting with the key and a hyphen. Use at most 24 lowercase letters, digits, underscores or hyphens in total. Keep IDs short so both parties fit in a check request.
- Choose `category` and `tag` pairs from [the catalog](../shared/catalog.js). Write a clear description in each `text` field. Set `handoff` to `public_spot` or `doorstep_pickup`.
- Put only approved exceptions in `concessions`. Give each condition a stable ID unique within the listing, using up to 32 lowercase letters, digits, underscores or hyphens. Use `[]` for firm terms. A passing check identifies a published clause. Members still decide whether to swap.
- Use a valid `YYYY-MM-DD` date, today or later in UTC. Expired offers disappear from searches but stay in public JSON until you remove them and republish.

For a working file named `offers.json`, generate the public site in a fresh directory.

```sh
npm run create-board -- --key oak --name "Oak Exchange" --origin https://oak.example.org \
  --listings ./offers.json --out ./oak-release
```

Repeat with a new output directory for each update. Keep the same origin, key and active listing IDs. Review the site before replacing a live release.

## Check and host the board

For a quick preview, serve the directory over HTTP. For example, run `python3 -m http.server 8090 --bind 127.0.0.1 --directory ./oak-release` and open [the local board](http://127.0.0.1:8090/). Search by item, filter by category and check the pickup conditions. Browsing and replying work without a key. Using the live assistant requires a visitor’s key. During a check, the model can see the request, listing ID, offer tag, catalog description, handoff and published conditions.

Upload the **contents** of the output directory at your HTTPS origin’s root. Include `.well-known/`, `runtime/`, `bridge/` and `_headers`. Cloudflare Pages can use this folder directly. On other hosts, reproduce the CORS and sandbox worker headers from `_headers`. Allow the Hub to frame `bridge/action-bridge.html`. The bridge accepts action calls only from `https://kula-hub.pages.dev`. The listing JSON is publicly readable.

For official checks, set `AGENTIC_WEB_DIR` to your local [agentic-web checkout](https://github.com/cognizant-ai-labs/agentic-web). Verify the generated bundle, then check your deployed partner URL. The partner URL ends with the network name, without an extension or trailing slash.

```sh
tools="$AGENTIC_WEB_DIR/skills/agentify-website/scripts"
node "$tools/build_network.mjs" ./oak-release/oak_swap_desk.hocon \
  --manifest ./oak-release/agent-manifest.json --check
node "$tools/check_partner.mjs" https://oak.example.org/oak_swap_desk \
  --origin https://kula-hub.pages.dev
```

To run the partner check before publishing, start `node "$tools/serve_site.mjs" ./oak-release --port 8090` in place of the preview server. In a second terminal, use the same checker with `http://127.0.0.1:8090/oak_swap_desk`. Repeat the check against the live origin to verify host headers.

## Request Hub registration

Your standalone site works independently. To request inclusion in Kula searches, open a pull request with the deployed network URL, the generated `registration.json` and the live partner check result. The file describes proposed additions for review. The Hub has a closed peer list and never imports the file automatically.

The Hub maintainer reviews the board, published terms, network and bridge. For an approved board, merge the following additions while preserving existing entries.

| Destination | Addition from `registration.json` |
| --- | --- |
| [shared/catalog.js](../shared/catalog.js) | Add `communityMeta` under its key in `COMMUNITY_META`. Choose a short map label and review the color. |
| [Hub manifest](../sites/hub/agent-manifest.json) | Append only the exact HTTPS origin in `allowed_peers`. Update the expected list in [site-config.test.mjs](../tests/site-config.test.mjs). |
| [Hub broker](../sites/hub/kula_hub.hocon) | Merge `link_labels`, append the URL in `tools` to the broker’s tools and name the new tool in the instructions. Append only the two keys under `allow.from_downstream.sly_data`, such as `offers_oak` and `prescreen_oak`. |

Keep tests for the four bundled boards scoped to their local fixtures. An external board does not need its listings copied into this repository. Run `npm run build`, `npm test` and `npm run build:check`. Include the updated generated files. With more than four boards, select the new board in place of another for a search. Verify a returned offer, its published condition and a reply on the correct origin.

Invitations include participants’ display names, items and terms. Exchange replies through the original community chat and verify the sender there. The short terms reference checks for accidental edits.
