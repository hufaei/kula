# Kula matching experiments

[Explore the results](https://kula-hub.pages.dev/experiments/) or [download the experiment package](https://kula-hub.pages.dev/experiments/kula-experiments.zip). The historical lists count **people**. The fictional boards count **queries**, then **single declines**. A separate test compares decisions on 10 original and 8 additional hand-labeled cases. None measures completed exchanges.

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

Rebuild both baselines, score each saved run and compare it with the prior version. All commands in this block work offline.

```sh
node experiments/demo/semantic.mjs > repeated.json
diff -u sites/hub/experiments/data/semantic.json repeated.json
node experiments/demo/semantic.mjs sites/hub/experiments/data/board-run.json
node experiments/demo/semantic.mjs sites/hub/experiments/data/gemini-run.json
node experiments/demo/compare.mjs > comparison.json
diff -u sites/hub/experiments/data/comparison.json comparison.json
```

### First routes awaiting checks

```sh
node experiments/demo/pending.mjs > pending.json
diff -u sites/hub/experiments/data/pending.json pending.json
node experiments/demo/pending.mjs --questions > questions.json
node experiments/demo/pending.mjs --pilot > pilot.json
diff -u sites/hub/experiments/data/pilot.json pilot.json
```

Fix the first candidate for each of the 424 public-meetup queries with no exact route. There are 319 with one check and 105 with two. Group the 529 checks by the complete request, published board response and requested tag. This gives 117 inputs on this frozen catalog. The question export omits answers and reports how often each input occurs.

Only five inputs match labeled tests with saved observations from both models. Score a route only when every check is covered. A route should advance if every label is a pass. Compare tags, keywords and each board, then feed passing records back into the Hub and build a proposal only for the same ordered route. Inspect the suggested handoff in the output. A pass measures eligibility to propose, with no claim about human acceptance or independent validation of the meeting details.

Eight routes qualify for this replay and 416 are unscored. One unresolved plaza check affects three routes. The Hub catches a mistaken pass on the unspecified drill fault. A single question can affect several routes, so these eight are a small selected sample. To extend the experiment, label the remaining 112 inputs before collecting new decisions. Keep refusals, requests for clarification and unresolved calls separate.

**Proposed pilot, unmeasured.** Pick the two most frequent pairs of new questions, then fill a budget of ten distinct inputs with frequent single checks. Break ties by catalog order. This covers 58 single-check and six two-check routes without using older decisions. The manifest maps each route to its question IDs. Occurrence counts refer to the entire frozen catalog. The sample favors common questions.

Before running any model, independently label each input as pass, fail or clarify and record the acceptable clause IDs for passes. Resolve disagreements first. Give each method only the evidence it normally receives. Compare the ten distinct decisions and the 64 route outcomes separately. Check that proposed terms match an accepted clause. Report false passes, missed routes and unresolved cases. Two models with at most one retry each would take at most 40 calls. The offline commands here make none.

### Cross-board alternatives and Hub replay

```sh
node experiments/demo/replay.mjs > replay.json
diff -u sites/hub/experiments/data/replay.json replay.json
```

Join the first exact route in each public-meetup query with its single-decline outcomes by offer and request. Verify the original invitees match. Of 150 queries solved only across boards, 68 retain an exact match whichever single invitee declines, 24 depend on who declines and 58 always lose the exact match. The last group may still have conditional routes. Each query counts once.

For the 18 labeled checks, run the current Hub on each recorded model pass and each proposed keyword pass using the one published clause. Score pass versus hold, grouping refusal and clarification as hold. Unresolved replies get no credit. The keyword baseline with the Hub gets 15 correct, Nemotron 17 and Gemini 18. This is a diagnostic replay on cases used in development, including later Hub fixes. It makes no new model requests and leaves the measured scores intact.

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

## Board decisions on published terms

A requester can only meet in public on Sunday. A bike owner offers porch pickup on Sunday or the public plaza on Saturday. Can they exchange? One model passed this request. The Hub originally accepted it too.

We kept the original ten requests, public evidence, binary labels and baseline rules. The next eight are four pairs. Within each pair only the published clause changes. They test alternate pickup dates, uncertain availability, limits on repair work and conditional diagnosis. We wrote the cases and labels in `experiments/demo/semantic-cases.json` before running the models. These are fictional fixtures. Neither model saw our labels, case IDs, scoring rules or explanations.

### One run per model on each version

| Method | Original 10, binary | Original 10, three-way | Additional 8, binary | Additional 8, three-way |
|---|---:|---:|---:|---:|
| Tags alone | 6 | — | 5 | — |
| Keyword rules | 9 | — | 4 | — |
| Nemotron 3.5 Lightning, free | 8 | 8 | 7 | 6 |
| Gemini 3.8 Flash | 10 | 10 | 8 | 8 |

The binary score compares **pass** with **hold**. A conflict and a request for more detail both hold the swap. A missing or unverified answer always loses a point. The three-way score requires the specific decision to pass, fail or clarify. For example, an unspecified drill fault needs clarification. We score the board before any Hub veto. A pass permits a proposal, which still needs member approval.

Tags alone pass equal tags. The keyword rule looks for a library and any required weekend day on equal tags. For repairs it looks for soldering and electrical symptoms and excludes mechanical faults. Neither baseline can request clarification.

| Original 10 only | Binary before → after | Unresolved before → after | Total seconds before → after | Calls after |
|---|---:|---:|---:|---:|
| Nemotron | 6 → 8 | 3 → 1 | 248.263 → 92.441 | 11 |
| Gemini | 9 → 10 | 0 → 0 | 173.353 → 44.844 | 10 |

Each case uses an isolated local board with real model inference. Times sum serial case durations, including client pacing. They exclude a five-site search and human decisions. Prior exports omitted call counts. Network load and sampling vary. This small, hand-labeled comparison cannot establish typical latency, general accuracy or how much each change contributed.

### Reading the evidence

- The original version asked models to look up the terms and copy listing IDs. The new board runner reads the terms first. Only the short question and public evidence go to the model. It may correct invalid arguments once. Code binds the two IDs and submits at most once. The collector checks the responding model, action order, public receipt and private record.
- Nemotron returned invalid decisions twice on `plaza`. No submission occurred. It also passed `fault-unspecified`, which the Hub blocked, and rejected `market-roster` instead of asking which day works. Gemini correctly allowed inspection of the humming amplifier, which it had rejected before.
- **After the measurement**, we tightened the Hub check for public meetups with several alternative days. An explicit day and public venue must appear together. Ambiguous wording can remain open. Offline replay now blocks Nemotron’s `porch-sunday` pass. The recorded `hubAccepted` remains true. The separate `replayChanges` list reports the difference. Scores still count both of Nemotron’s false passes as errors. We also restricted unbound chat to listing discovery and moved the runtime model verification ahead of submission. No extra provider calls were made for these follow-up checks.
- `prior-semantic.json`, `prior-openrouter.json` and `prior-gemini.json` preserve the old inputs and outcomes. The current exports are `board-run.json` and `gemini-run.json`. The offline scorer checks row order, input fingerprints, model names, IDs and clauses. It recomputes the Hub decision on each pass. Exports omit credentials, private reasons and model prose. Local files alone cannot authenticate their authors.

### Optional new measurement

Use the **full repository** with Node.js 22+. The ZIP contains the offline comparison. The [collector](https://github.com/hufaei/kula/blob/codex/kula-interactive-swap/experiments/demo/board-run.mjs) and [provider CLI](https://github.com/hufaei/kula/blob/codex/kula-interactive-swap/experiments/demo/measure.mjs) also require the product runtime. Choose one command below. Each sends fictional evidence to the named provider and uses quota for up to 36 model calls. Supply the selected key through the environment.

```sh
# OPENROUTER_API_KEY, only nvidia/nemotron-3.5-lightning:free after a zero-price catalog check
node experiments/demo/measure.mjs --run openrouter > measured.json
# GEMINI_API_KEY, models/gemini-3.8-flash via Google, charges may apply
node experiments/demo/measure.mjs --run gemini > measured-google.json
```

Score the new file offline with `node experiments/demo/semantic.mjs measured.json` or substitute `measured-google.json`. Keep both original exports for comparison.
