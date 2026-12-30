"""Exact participant-disjoint selections for the two sparse BookMooch inputs."""
from functools import lru_cache

def packing(out, cutoff):
    # Enumerate simple directed cycles, then collapse paths with the same participant set.
    groups = set()
    def visit(path):
        for recipient in out[path[-1]]:
            if recipient == path[0]:
                groups.add(tuple(sorted(path)))
            elif len(path) < cutoff and recipient > path[0] and recipient not in path:
                visit(path + (recipient,))
    for start in out:
        visit((start,))
    groups = sorted(groups)
    slots = {}
    for i, group in enumerate(groups):
        for user in group:
            slots[user] = slots.get(user, 0) | (1 << i)
    overlap = []
    for group in groups:
        mask = 0
        for user in group:
            mask |= slots[user]
        overlap.append(mask)

    @lru_cache(maxsize=None)
    def best(pool):
        if not pool:
            return 0
        # These cases partition all solutions: skip the busiest person or take
        # exactly one incident group and remove all conflicts with that group.
        choices = max((pool & p for p in slots.values()), key=int.bit_count)
        score = best(pool ^ choices)
        while choices:
            bit = choices & -choices
            i = bit.bit_length() - 1
            score = max(score, len(groups[i]) + best(pool & ~overlap[i]))
            choices ^= bit
        return score
    pool = (1 << len(groups)) - 1
    score = best(pool)
    # Recover an optimal selection and verify that nobody is assigned twice.
    used = set()
    while pool:
        choices = max((pool & p for p in slots.values()), key=int.bit_count)
        if best(pool) == best(pool ^ choices):
            pool ^= choices
            continue
        while choices:
            bit = choices & -choices
            i = bit.bit_length() - 1
            if best(pool) == len(groups[i]) + best(pool & ~overlap[i]):
                if used.intersection(groups[i]):
                    raise ValueError('Reused a participant')
                used.update(groups[i])
                pool &= ~overlap[i]
                break
            choices ^= bit
        else:
            raise ValueError('No selection attains the optimum')
    if len(used) != score:
        raise ValueError('Recovered selection has a different size')
    best.cache_clear()
    return score
