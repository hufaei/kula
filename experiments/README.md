# Kula matching experiments

[Explore the results](https://kula-hub.pages.dev/experiments/) or [download the experiment package](https://kula-hub.pages.dev/experiments/kula-experiments.zip). One experiment counts **people** on historical exchange lists. The other counts **queries** in a fictional catalog. Both measure possible matches. We have no evidence of completed exchanges or the effect of AI.

## Reproduce the results

Run these commands at the root of the Kula checkout or unzipped experiment package. No package installation, API key or running site is required. The package includes the matching engine and sample listings, first tested at Kula revision `e4d6e2c`. The two reference CSVs are in `sites/hub/experiments/data/`.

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
