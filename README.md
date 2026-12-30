<div align="center">
  <a href="https://kula-hub.pages.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/kula-mark-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="sites/hub/assets/shell-a.svg" />
      <img src="sites/hub/assets/shell-a.svg" alt="Kula logo" width="76" height="76" />
    </picture>
  </a>

  <h1>Kula</h1>

  <p>
    <strong>Trade a monitor for a bike, even when the bike owner wants a film camera.</strong><br />
    Kula finds swaps across independent community websites in your browser.
  </p>

  <p>
    <a href="https://kula-hub.pages.dev/"><strong>Open Kula</strong></a>
    &nbsp;·&nbsp;
    <a href="https://kula-hub.pages.dev/?tour=1"><strong>Try without an API key</strong></a>
    &nbsp;·&nbsp;
    <a href="https://youtu.be/Z2v5BBEsnyA">Watch the demo (1:59)</a>
  </p>

  <p>
    Built for the <a href="https://cognizant-agenticweb.devpost.com/">Open Agentic Web Challenge</a>
    &nbsp;·&nbsp;
    <a href="https://github.com/hufaei/kula/tree/kula-v0.1.0-freeze">Submitted version</a>
  </p>

  <p>
    <a href="https://github.com/hufaei/kula/actions/workflows/deploy.yml"><img src="https://github.com/hufaei/kula/actions/workflows/deploy.yml/badge.svg" alt="Deploy Kula Sites" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-141413.svg" alt="MIT License" /></a>
    <a href="https://github.com/cognizant-ai-labs/agentic-web"><img src="https://img.shields.io/badge/Open_Agentic_Web-static_runtime-C85A17.svg" alt="Open Agentic Web" /></a>
    <img src="https://img.shields.io/badge/node-%3E%3D22-157a3e.svg" alt="Node.js 22+" />
  </p>

  <br />

  <a href="https://kula-hub.pages.dev">
    <img src="docs/assets/hero-ring.jpg" alt="Kula Hub showing a 4-party pre-screened swap ring across three community boards" width="100%" />
  </a>
  <p>
    <a href="#live-network">Community boards</a>
    &nbsp;·&nbsp;
    <a href="#try-it-live">Walkthrough</a>
    &nbsp;·&nbsp;
    <a href="#matching-experiments">Experiments</a>
    &nbsp;·&nbsp;
    <a href="#how-it-works">How it works</a>
    &nbsp;·&nbsp;
    <a href="#add-your-own-community-board">Add a board</a>
  </p>
</div>

---

## Why Kula?

Kula takes its name from the [Kula Ring](https://uoamuseums.wordpress.com/2015/12/22/the-kula-ring-and-sir-william-macgregor/), a tradition of gift exchange in the Massim region of Papua New Guinea. Shell necklaces travel clockwise between islands. Shell armbands travel the other way.

**In my version, the islands are websites.** A campus move-out board, a neighborhood exchange, a repair café and a tool library each have their own listings and their own agent.

Say you need a bike. Maya has one, but she wants a film camera. You've got a spare monitor. Why should Maya have to want your monitor?

Sam wants it. In return, he can take a look at Leo's broken amp. Leo has the camera Maya wants, and Maya can give you the bike.

With your permission, Kula asks the boards for offers and finds that route in your browser. A board can check whether Maya offers to meet in public. Each person still decides whether to take part. If Maya declines, you can look for another route.

The demo uses 60 fictional listings across four boards. All five sites run on static HTML, CSS and JavaScript with the [Open Agentic Web runtime](https://github.com/cognizant-ai-labs/agentic-web).

## Live Network

All five sites are deployed as independent static origins on Cloudflare Pages. Each community board publishes its own CORS-enabled Open Agentic Web manifest, listings, standalone swap desk UI, and independent `confirm.html` sign-off page.

| Site | Live URL | Network | Role |
| --- | --- | --- | --- |
| **Kula Hub** | [kula-hub.pages.dev](https://kula-hub.pages.dev) | `kula_hub` (`ring_broker`) | Organizer UI, interactive swap-network map, deterministic ring solver, proposal panel |
| **Maple Hall Move-Out Board** | [kula-maple-hall.pages.dev](https://kula-maple-hall.pages.dev) | `maple_swap_desk` (`swap_desk`) | North Campus student move-out listings + member `confirm.html` |
| **Riverside Exchange** | [kula-riverside.pages.dev](https://kula-riverside.pages.dev) | `riverside_swap_desk` (`swap_desk`) | Neighborhood mutual-aid listings + member `confirm.html` |
| **Fixit Cafe Repair Volunteers** | [kula-fixit-cafe.pages.dev](https://kula-fixit-cafe.pages.dev) | `fixit_swap_desk` (`swap_desk`) | Saturday repair clinic volunteers + member `confirm.html` |
| **Oak Street Tool Library** | [kula-tool-library.pages.dev](https://kula-tool-library.pages.dev) | `tool_library_swap_desk` (`swap_desk`) | Shared tool lending shelf + backup ring node |

## Try It Live

**Without a key** open [the interactive demo](https://kula-hub.pages.dev/?tour=1) or select **Try a full swap** below the search form. Replay the two board checks, create a proposal and decline as Maya. Find another route, check its terms and play the remaining roles. The Hub calculates both routes locally. The four [recorded check outcomes](docs/interactive-demo.md) come from a previous Gemini 3.8 Flash walkthrough. You decide every member’s response. The demo keeps separate progress and sends no model requests.

To try a different path, choose an example and select **Try this swap**. The tent swap needs no checks. The headphones swap lets you review Elena’s published meetup option yourself. Each example keeps its own replies.

### With a live model

1. Open the [Hub](https://kula-hub.pages.dev). Type your own descriptions, pick catalog suggestions or select **Examples → 24-inch monitor → Commuter bike**. Select **Find a swap**. If prompted, configure your provider key, choose **Save and start** and repeat the search.
2. Review each board request in place. When all four boards reply, this example has two open questions. **What will each board receive?** previews them.
3. Select **Ask 2 boards to check**. Fixit Cafe checks the repair and Maple Hall checks the meetup. If both pass, select **Create proposal** and review the route and times. The organizer counts as confirmed.
4. To play a role in the same browser, open **Demo as Maya** on Maple Hall. Choose **Confirm my part** or **Decline**, then **Record & return to Kula**. The original Hub tab updates. If Maya declined, **Find another route** uses Sam, Nadia and Devon. Review the new checks and create a fresh proposal. Sam’s Saturday repair visit is separate from the proposed Sunday handoff.
5. Repeat for the remaining participants. The **Kula Handoff Pass** appears when everyone confirms. Choose **New search** and open **Examples** to try the three-person tent swap or the turntable swap with a meetup check.

For separate devices, use **Copy invite** or **Share** and send the invitation in the member’s community chat. Have them send a reply link or code back in that chat. Open the link in the organizer’s browser or paste it and choose **Review**. Check the sender and terms before selecting **Record reply**. The Hub stores the proposal in that browser. Kula has no message delivery service or cross-device sync.

Select an item on the ring or use **Follow the swap** to step through each handoff. See the [illustrated interaction guide](DESIGN.md) for the four boards, phone views and revised route.

The screenshots use local sample states and scripted model replies. A live provider may reach a different verdict.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/gaps-local.jpg" alt="The Hub marks two checks on a four-person route" />
      <br /><sub>60 listings matched locally, with two conditions to check</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/confirm-cross-origin.jpg" alt="Maya reviews the swap on the Maple Hall site" />
      <br /><sub>Maya can confirm or decline on her board</sub>
    </td>
  </tr>
</table>

> **Key storage**
> The model provider you select receives your requests. Use **Forget key** on a shared browser. Each site has its own saved settings.

## Matching experiments

[Explore the results](https://kula-hub.pages.dev/experiments/) · [Reproduce the calculations](experiments/README.md) · [Download code and results](sites/hub/experiments/kula-experiments.zip)

On [SwapIt’s historical BookMooch lists](https://swapit.github.io/), 4,506 readers listed both offers and wishes in the yearlong sample. **28** had a possible two-person swap. Allowing up to three people raised that count to **84**, and up to four raised it to **153**. Some routes need the same reader. With each person used once, at most 94 could participate in a single round of swaps of up to four people.

On **Kula’s fictional boards**, we ran all 992 ordered offer and request combinations for 32 distinct items. Two-person swaps covered 51 queries. Up to four people on any one board covered 92. Keeping that limit and allowing all four boards together covered 242. These counts measure exact matching opportunities. These counts cannot tell us how many exchanges would finish.

**After a refusal** we removed one invitee at a time from each first exact route. Of [528 simulated declines](sites/hub/experiments/data/one-decline.csv), **301** left another exact route, **175** needed checks and **52** left no route. For 125 of the 242 queries, a backup exact route existed for every individual refusal. [Try changing who declines](https://kula-hub.pages.dev/experiments/#declines).

**Can the board tell which day works?** We kept [10 original checks and added 8 paired cases](experiments/README.md). Each pair changes only the published condition. In one run Gemini 3.8 Flash got 10/10 and 8/8 on the binary decision. Nemotron 3.5 Lightning got 8/10 and 7/8. Keyword rules got 9/10 and 4/8. Nemotron mistakenly accepted Sunday porch pickup for a public meetup. The Hub missed it too. [Offline replay](sites/hub/experiments/data/comparison.json) shows the later Hub fix separately. The examples are small, fictional and hand-labeled.

## How It Works

```mermaid
flowchart LR
  subgraph Boards["4 Independent Community Origins (*.pages.dev)"]
    B1["listings.json + bridge-actions.js<br/>list_open_offers · check_concession · submit_prescreen"]
    B2["Community swap_desk LLM<br/>bounded gap & flexibility check"]
    B3["Independent confirm.html<br/>human sign-off on member's own origin"]
  end

  subgraph Hub["Kula Hub (Visitor Browser)"]
    S["Local matching inputs<br/>offers_* · prescreen_*"]
    R["shared/ring-engine.js<br/>deterministic cycles (len <= 4) + gaps"]
    A["ring_broker<br/>board selection and free-text mapping"]
    P["issue_proposal (P4 dialog)<br/>#proposal= links + all-member Handoff Pass"]
  end

  B1 -- "sly_data (private)" --> S --> R
  A -- "request offers with consent" --> B2
  R -- "ask boards to check approved gaps" --> B2
  B2 -- "code-validated submit_prescreen" --> S
  R -- "active ring" --> P
  P -- "star-topology #proposal=" --> B3
  B3 -- "reply code or same-browser return link" --> P
```

### What leaves the browser

- **Matching** runs in [ring-engine.js](shared/ring-engine.js). Boards publish public JSON. The board actions pass bulk listings and validated checks through allowlisted `sly_data` fields. The solver looks for cycles through you with up to four participants.
- **AI requests** include chat, custom item descriptions when mapping them to catalog tags, and ordinary tool results. Checks use listing IDs and short catalog, repair or meetup details from a fixed vocabulary. A board’s AI sees the offer tag, relevant skills, handoff method and published concessions. A passing check requires a valid clause on that offer. The Hub also checks board ownership and the requested listing ID.
- **Invitations** include participants' display names, items and terms in the URL fragment. Share them only with the group. The 12-character terms reference detects accidental edits. Anyone holding the invitation can generate a reply, so verify the sender in your community chat.
- **Replies** apply to the current proposal. Dismissing it, resetting or changing routes closes it. A replacement proposal needs fresh replies. If browser storage is unavailable, keep the original tab open.

## How checks become proposals

The form owns the selected items and meetup rule. A search can classify an unresolved description using a valid category and tag pair. Change an existing item or meetup rule with **Edit**. Each website action declares its input and public result schemas. The four partner tools use the runtime’s single text request field.

The [board check](sites/hub/board-check.js) reads the terms for the pending pair. The model sees the public evidence and a short question. The browser supplies the listing IDs. One invalid decision can be corrected once, before submission. An incomplete or conflicting receipt stops the check. A board can request more information without rejecting the route. The Hub matches each pre-screen to the requested board, offer and recipient. A passing check identifies a published clause. The Hub can veto an unsupported repair even if a board approves it. Unknown repair symptoms can remain unmatched. Both parties see the same task, conditions for paying for parts and original clause. Meeting times are suggestions. Repairs have a separate appointment.

For catalog items, the [Hub workflow](sites/hub/workflow-runner.js) asks the broker to select board tools once. Each approved board runs its own agent. The map counts replies as they arrive, then the browser matches the listings. **Ask boards to check** sends the displayed questions directly to the relevant board agents. **Retry open checks** requests only missing checks for the current route. Chat and searches that need free-text mapping use the ordinary agent loop.

**Create proposal** opens a browser review without another model request. The Hub releases invitations after the organizer approves the route and the action returns a matching proposal ID. Each participant still needs to confirm.

## Add Your Own Community Board

Run this command from a checkout with Node.js 22 or later.

```sh
npm run create-board -- --key oak --name "Oak Exchange" --origin https://oak.example.org
```

This generates a standalone static site and a registration file locally. See [Start a community swap board](docs/board-onboarding.md) to supply your own public listings, preview the board and register it with the Hub. The Hub keeps a closed peer list. With more than four registered boards, choose up to four for a search. Each visitor message allows up to four partner calls and one call per board.

## Local Development & Verification

Use **Node.js 22+**. Run `npm test` offline. For builds and conformance checks, set `AGENTIC_WEB_DIR` to a local [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) checkout. Browser checks also require Chrome or Chromium. Run these commands from the Kula repository root.

```bash
npm test
export AGENTIC_WEB_DIR="../agentic-web"
npm run build
npm run build:check
npm run verify
npm run dev
```

Open [the local Hub](http://127.0.0.1:8080). The boards run on `localhost:8081` through `8084`. Stop the dev server before running `npm run verify` again. It uses those ports for four partner checks and the Hub's scripted site check. To run alongside another checkout, set `KULA_BASE_PORT` to the first of five available consecutive ports.

Edit reusable code in `shared/` and network definitions in `.hocon`. Run `npm run build` to regenerate the site copies and network files. The official runtime is vendored unchanged. Deploy the board readers before the Hub when updating the invitation format. The deploy script uses this order.

<details>
<summary><strong>Live verification, Playwright E2E &amp; Cloudflare Pages deployment</strong></summary>

The optional browser suite also needs `playwright-core` or `PLAYWRIGHT_CORE_DIR`.

```bash
# Full Stage 1 conformance against live Cloudflare Pages
# (set CONFORMANCE_OTARI_API_KEY to also exercise live P2 real-model check)
node scripts/verify-all.mjs --live

# Playwright E2E with scripted replies and sample listing checks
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
  board.js, confirm.js    # Board browsing and member replies shared across communities
templates/
  community/              # Reusable static community site template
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
  assets/                 # Light/dark brand SVGs & local product screenshots
  superpowers/specs/      # System design specification
```

</details>

## Documentation & License

- [Original design specification](docs/superpowers/specs/2026-12-25-kula-design.md)
- [Community node template](templates/community/README.md)
- [MIT license](LICENSE)
