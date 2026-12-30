"""Historical-list coverage. Python 3.10+, stdlib only. No downloads or user-level output."""
import argparse
import csv
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile
from packing import packing

# Names and CRC values in the original SwapIt archive. Only the six list files are read.
DATASETS = {
    'bookmooch/bm1y': (2004402698, 2619174627),
    'bookmooch/bm6m': (2311524552, 2258268120),
    'ratebeer': (4167541451, 1905641058),
}

def load(z, path, expected):
    if z.getinfo(path).CRC != expected:
        raise ValueError(f'Unexpected file version: {path}')
    seen = defaultdict(set)
    n = 0
    with z.open(path) as f:
        for raw in csv.reader(io.TextIOWrapper(f, encoding='ascii', newline='')):
            user, item = map(int, raw[:2])
            seen[user].add(item)
            n += 1
    return seen, n

def shortest(user, out, incoming):
    # Each node is a person. An edge points from giver to recipient.
    direct = out[user] & incoming[user]
    if direct:
        return (user, min(direct))
    for first in sorted(out[user]):
        ends = out[first] & incoming[user]
        if ends:
            return (user, first, min(ends))
    for first in sorted(out[user]):
        for last in sorted(incoming[user]):
            via = out[first] & incoming[last]
            if via:
                return (user, first, min(via), last)
    return ()

def verify_distance(user, out, incoming):
    # Independent bounded breadth-first search for a return edge.
    visited = {user}
    frontier = {user}
    for step in (2, 3, 4):
        frontier = set().union(*(out[v] for v in frontier)) - visited
        if frontier & incoming[user]:
            return step
        visited.update(frontier)
    return 0

def analyze(z, name, checks):
    h, w = DATASETS[name]
    offers, nh = load(z, name + '/have.csv', h)
    wishes, nw = load(z, name + '/wish.csv', w)
    cohort = sorted(offers.keys() & wishes.keys())
    by_item = defaultdict(set)
    ambiguous = 0
    for user in cohort:
        overlap = offers[user] & wishes[user]
        ambiguous += len(overlap)
        offers[user] -= overlap
        wishes[user] -= overlap
        for item in wishes[user]:
            by_item[item].add(user)
    out = {u: set().union(*(by_item.get(i, ()) for i in offers[u])) - {u} for u in cohort}
    incoming = {u:set() for u in cohort}
    for source, targets in out.items():
        for dest in targets:
            incoming[dest].add(source)
    tally = Counter()
    for u in cohort:
        route = shortest(u, out, incoming)
        n = len(route)
        if n != verify_distance(u, out, incoming):
            raise ValueError('Shortest cycle search and independent check disagree')
        tally[n] += 1
        if not route:
            continue
        if len(set(route)) != n:
            raise ValueError('Repeated participant')
        # One specific item per hop, consistent with the two lists at that edge.
        goods = [min(offers[v] & wishes[route[(i+1)%n]]) for i,v in enumerate(route)]
        if len(set(goods)) != n:
            raise ValueError('Repeated item in shortest route')
        # Remap product IDs within this route. No original person or product ID leaves Python.
        checks.append([goods.index(x) for x in goods])
    direct = tally[2]
    three = direct + tally[3]
    four = three + tally[4]
    # Only the sparse book inputs are small enough for exact group packing here.
    slots = [packing(out,k) for k in (2,3,4)] if name.startswith('bookmooch/') else ['', '', '']
    return dict(dataset=name, have_rows=nh, wish_rows=nw,
                either_list_users=len(offers.keys() | wishes.keys()), both_list_users=len(cohort),
                overlapping_user_item_pairs_removed=ambiguous,
                direct_users=direct, up_to_3_users=three, up_to_4_users=four,
                added_users=four-direct, uncovered_users=tally[0],
                direct_pct=round(direct*100/len(cohort), 3),
                up_to_4_pct=round(four*100/len(cohort), 3),
                coverage_ratio=round(four/direct, 3) if direct else '',
                disjoint_max_2_users=slots[0], disjoint_max_3_users=slots[1], disjoint_max_4_users=slots[2])

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('source', type=Path, help='swapit-data.zip downloaded from the authors')
    ap.add_argument('--kula', type=Path, help='Optional local Kula checkout for a structural replay')
    opts = ap.parse_args()
    checks = []
    with ZipFile(opts.source) as z:
        rows = [analyze(z, name, checks) for name in DATASETS]
    if opts.kula:
        subprocess.run(['node', str(Path(__file__).with_name('check-cycles.mjs')), str(opts.kula.resolve())],
                       input=json.dumps(checks), text=True, check=True)
    writer = csv.DictWriter(sys.stdout,fieldnames=list(rows[0]),lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)

if __name__=='__main__':
    main()
