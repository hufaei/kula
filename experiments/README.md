# Kula matching experiments

[Explore the results](https://kula-hub.pages.dev/experiments/) or [download the experiment package](https://kula-hub.pages.dev/experiments/kula-experiments.zip). The historical lists count **people**. The fictional boards count **queries**, then **single declines**. A separate test compares decisions on ten hand-labeled requests. None measures completed exchanges.

## Reproduce the results

Run the offline commands below at the root of the Kula checkout or unzipped experiment package. You need no package installation, API key or running site. Reference results live in `sites/hub/experiments/data/`. The optional live collection step at the end requires the full checkout.

### Historical lists

Use Python 3.10+ and download the [original SwapIt ZIP](https://swapit.github.io/data/swapit-data.zip) directly from the authors. Leave it zipped. The script reads only six list files and compares their CRCs with the original archive. It writes aggregate counts only.

```sh
python3 -B experiments/coverage.py /path/to/swapit-data.zip > repeated.csv
diff -u sites/hub/experiments/data/results.csv repeated.csv
```

For the optional structural check, install Node.js 22+ and add `--kula .` before redirecting the output.

```sh
python3 -B experiments/coverage.py /path/to/swapit-data.zip --kula . > checked.csv
diff -u sites/hub/experiments/data/results.csv checked.csv
```

### Fictional catalog

Run with Node.js 22+. Each row reports one distinct offer and request. A 1 marks an exact match under the named search rule. A provisional route still needs at least one check.

```sh
node experiments/demo/coverage.mjs > demo-repeated.csv
diff -u sites/hub/experiments/data/coverage.csv demo-repeated.csv
node experiments/demo/one-decline.mjs > declines.csv
diff -u sites/hub/experiments/data/one-decline.csv declines.csv
```

### Board checks

The first command rebuilds both deterministic comparisons. The last scores the saved model decisions offline. It does not call a provider.

```sh
node experiments/demo/semantic.mjs > repeated.json
diff -u sites/hub/experiments/data/semantic.json repeated.json
node experiments/demo/semantic.mjs sites/hub/experiments/data/board-run.json
```

## Historical exchange lists

Jérémie Rappaz, Maria Vladarean, Julian McAuley and Michele Catasta released these lists for [SwapIt](https://swapit.github.io/) at WSDM 2017. See the [study](https://swapit.github.io/data/wsdm238-rappazA.pdf) and [field definitions](https://github.com/swapit/code/blob/master/data/README.md). We calculated these results from their public files using a different denominator from the study. The original lists stay with the authors.

| File group | People on both lists | Pairs | Up to 3 | Up to 4 | Extra vs. pairs | Share, pairs to up to 4 |
|---|---:|---:|---:|---:|---:|---:|
| BookMooch bm1y | 4,506 | 28 | 84 | 153 | 125 | 0.62% to 3.40% |
| BookMooch bm6m | 3,300 | 13 | 33 | 44 | 31 | 0.39% to 1.33% |
| RateBeer | 1,544 | 1,461 | 1,521 | 1,521 | 60 | 94.62% to 98.51% |

Counts are cumulative. Each column counts a person once when they appear in at least one candidate cycle. Different cycles can rely on the same person. The book windows overlap and must stay separate. The large differences between platforms caution against projecting one multiplier onto another community.

### One round without sharing participants

A separate exhaustive optimizer finds the most people who could take part in one round on the sparse book lists. It enumerates cycles of two to four people, merges alternatives with identical participant sets, then branches on skipping a person or selecting one group containing them. The code recovers an optimal selection and checks its size and participant uniqueness.

| File group | Pairs | Up to 3 | Up to 4 |
|---|---:|---:|---:|
| BookMooch bm1y | 22 | 67 | 94 |
| BookMooch bm6m | 10 | 25 | 30 |

These modeled ceilings assume concurrent availability and acceptance of one listed item for another. We did not run this optimizer on the much denser RateBeer graph. Those columns are blank in results.csv. The live Kula product searches around one organizer. This global assignment analysis runs separately.

### How we counted

1. Read the first two columns of have.csv and wish.csv for each file group separately. Deduplicate rows. Count everyone on both lists in the denominator, including people without a match. Ignore items an individual lists on both sides for that individual.
2. Connect giver A to recipient B when their lists share an exact item ID. Exclude self-edges. A person can offer any one listed item and receive any one wish. Search simple directed cycles with two, three or four distinct people. Check each minimum length with a separate breadth-first search.
3. The pooled lists give no guarantee of availability on the same day. BookMooch timestamps span September 2014 to September 2015 for bm1y and March to September 2015 for bm6m. RateBeer lists have no timestamps. The paper discusses the absence of a reliable simultaneous snapshot for GameSwap, which we excluded.
4. We omit shipping, location, price, membership rules, condition and willingness to trade. No live participants were contacted. These lists cannot identify the effect of combining independent communities.
5. Python finds the historical candidates. The optional Node step reduces one candidate per covered person to an isolated ring of single-item listings with locally renumbered items. It checks the length and exact edges in the Kula engine. The 1,718 structural checks overlap across people and file groups.

## Kula sample catalog

At the fixed date of December 30, 2026, the four sample boards contained 60 fictional listings. The test pairs each of the 32 catalog items with every other item in both directions. This gives 992 ordered queries with the organizer's public-meetup rule.

| Exact matches | Queries |
|---|---:|
| Pairs across all boards | 51 |
| Up to four people on any single board | 92 |
| Up to four people across all boards | 242 |

Each row includes all queries from the row above. We test every board on its own and count a query once if any one board can solve it. Allowing routes across boards adds 150 queries at the same four-person limit. Another 424 queries have only candidates needing checks and 326 have no route. The difference applies to this catalog alone.

### One decline at a time

For each of the **242 initially exact queries**, take the engine’s first route. Remove one invitee’s listing, run the same search again and restore the listing before the next case. Every fictional member has exactly one listing. The organizer remains in every search. The engine can use up to four people and at most two open checks.

| Outcome | Count |
|---|---:|
| Another exact route | 301 |
| Only a provisional route, with checks still open | 175 |
| No route | 52 |
| **Single declines tested** | **528** |

The 51 pairs, 96 three-person routes and 95 four-person routes contribute one, two and three cases each. Counting each query once, **125 of 242** retained an exact route for every possible single decline on that first route. Another 34 retained one for some declines and 83 never retained one. The script checks that each exact alternative exists in the original list of exact routes and omits the declining member. These are exhaustive scenarios for this catalog and ranking. They give no estimate of refusal or recovery probabilities in real communities.

## Ten checks against published terms

We wrote four positive and six negative cases in `experiments/demo/semantic-cases.json` before running the board agents. Each isolates one gap in a two- or three-person route with exact other steps. The engine creates the request and the board returns its actual published terms. A pass means the offer plausibly covers the request under its stated conditions. A fail means conflict or insufficient evidence. Neither is a member decision.

The first two cases hold the provider, requester, tag and parts offer fixed. Only the description changes, from an intermittent drill trigger to a cracked mechanical gearbox. Other controls cover a wrong specialty, no fault description, refusal to cover parts and public meetups on incompatible days.

- **Tags alone** pass equal tags. They miss both plausible repairs and accept two incompatible meetup days.
- **Keyword rules** look for a library and the requested weekend day on equal tags. For repair gaps they check for soldering, an electrical symptom and no mechanical fault. These rules miss the requester’s refusal to pay for parts.
- **Board agent** uses one isolated local runtime session per case. Only the generated request goes to the board, with no labels, reasons or prior conversation. We require a successful terms lookup and a later matching submission from a verified model turn. Errors and missing receipts stay unresolved. We score the board verdict before any separate Hub veto, which is recorded as `hubAccepted: false`.

One OpenRouter run on December 30, 2026 used `nvidia/nemotron-3.5-lightning:free`. Every row below covers all ten cases. “Open” means there was no verified decision to score.

| Method | Correct | False pass | False fail | Open |
|---|---:|---:|---:|---:|
| Tags alone | 6 | 2 | 2 | 0 |
| Keyword rules | 9 | 1 | 0 | 0 |
| Board agent | 6 | 1 | 0 | 3 |

The board agent distinguished the trigger from the gearbox and caught the parts conflict. It passed a drill with no fault described. The Hub blocked that pass. Both unrestricted public meetup checks and the Saturday-only request for a Sunday handoff remained open. We kept all three in the denominator.

Each result includes a fingerprint of the request, supplier terms, requested tag and board network. The scorer checks the full case order, fingerprints, listing IDs and clause IDs. A local JSON file cannot prove authorship. The export omits provider text, failure explanations, private messages and credentials. Timing includes any client pacing.

We wrote the rules and chose the ten cases ourselves. These examples can expose mistakes, but one small run cannot establish a general advantage for a model or predict how often swaps succeed.

### Optional new measurement

Only in the **full checkout**, with `OPENROUTER_API_KEY` already configured, the following opt-in command sends fictional board requests and tool results to OpenRouter. It checks that `nvidia/nemotron-3.5-lightning:free` supports tools and lists zero prompt and completion prices. It uses up to 50 model calls and consumes free quota. Results can vary or remain unresolved.

```sh
node experiments/demo/openrouter-free.mjs --run > measured.json
node experiments/demo/semantic.mjs measured.json
```
