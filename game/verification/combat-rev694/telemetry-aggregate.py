#!/usr/bin/env python3
"""Aggregate completed native-telemetry quartets, never silently pool partial shards."""

import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re

REVISIONS = ("pre", "concept", "fix", "live")
KEYS = "id star grade stage accuracy profile composition partySeed fixture".split()
METRICS = (
    "n wins losses timeouts other questions rounds enemyActions allyDamageDealt "
    "enemyDamageRecordedUnattributed allyHpRestored ultimateUses exSpent "
    "hpAfter mpAfter hpRemainingPct mpRemainingPct"
).split()
NAME = re.compile(r"stage-(pre|concept|fix|live)-([^-]+)-(\d+)\.jsonl")


def summarize(paths):
    cells = defaultdict(dict)
    accepted_batches = set()
    for path in paths:
        match = NAME.fullmatch(path.name)
        if not match:
            raise ValueError(f"unexpected telemetry file: {path.name}")
        revision, seed_group, shard = match.groups()
        batch = (revision, seed_group, int(shard))
        if batch in accepted_batches:
            raise ValueError(f"duplicate telemetry file for {batch}")
        accepted_batches.add(batch)
        with path.open(encoding="utf-8") as stream:
            for line in stream:
                row = json.loads(line)
                key = (int(shard), seed_group, *(row[k] for k in KEYS))
                if revision in cells[key]:
                    raise ValueError(f"duplicate condition for {revision} {key}")
                if row["n"] != sum(row[k] for k in ("wins", "losses", "timeouts", "other")):
                    raise ValueError(f"non-reconciled outcomes for {revision} {key}")
                if not all(math.isfinite(row[k]) for k in METRICS):
                    raise ValueError(f"missing or non-finite telemetry for {revision} {key}")
                cells[key][revision] = row
    shards = sorted({s for _, _, s in accepted_batches})
    if not shards:
        raise ValueError("no telemetry")
    for shard in shards:
        observed = {(r, s) for r, s, sh in accepted_batches if shard == sh}
        expected = {(r, s) for r in REVISIONS for s in ("seedA", "seedB")}
        if observed != expected:
            raise ValueError(f"shard {shard} missing {sorted(expected - observed)}")
    reasons = Counter()
    grouped = defaultdict(Counter)
    totals = {revision: Counter() for revision in REVISIONS}
    identities = set()
    for key, arms in cells.items():
        if set(arms) != set(REVISIONS):
            reasons["missing_revision"] += 1
            continue
        if key[-1]:
            reasons["fixture"] += 1
            continue
        layout = {(r["dungeonId"], r["floor"], tuple(r["formation"])) for r in arms.values()}
        if len(layout) != 1:
            reasons["different_formation_or_location"] += 1
            continue
        if len({r["n"] for r in arms.values()}) != 1:
            reasons["trial_count_mismatch"] += 1
            continue
        reasons["matched"] += 1
        identities.add(key[2])
        for revision, row in arms.items():
            metrics = {k: row[k] for k in METRICS}
            grouped[row["star"], row["grade"], row["stage"], row["accuracy"], revision].update(metrics)
            totals[revision].update(metrics)
    if not reasons["matched"]:
        raise ValueError("no matched non-fixture cells")
    return {
        "shards": shards,
        "distinctCells": len(cells),
        "matchedNaturalCells": reasons["matched"],
        "matchedIdentityCount": len(identities),
        "pairingCounts": dict(reasons),
        "totals": totals,
        "strata": [
            dict(star=k[0], grade=k[1], stage=k[2], accuracy=k[3], era=k[4], **totals)
            for k, totals in sorted(grouped.items())
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    options = parser.parse_args()
    print(json.dumps(summarize(options.files), ensure_ascii=False, separators=(",", ":")))
