"""Summarize matched rows from matrix.mjs --csv, counting each fixed seed once."""
import csv
import statistics
import sys
from collections import defaultdict

with open(sys.argv[1], newline="", encoding="utf-8") as stream:
    rows = list(csv.DictReader(stream))
assert rows, "No simulation rows"
groups = defaultdict(dict)
for row in rows:
    assert row["source"] == "controlled"
    group = groups[row["star"], row["kind"], row["mode"]]
    key = row["inputKey"]
    assert key not in group, key
    assert len(row["outcomes"]) == int(row["n"]), key
    group[key] = row

metrics = {"rounds": "rounds", "questions": "questions", "dealt": "dealt", "taken": "taken",
           "healed": "healed", "skill_mp_spent": "mpSpent"}
keys = ("star", "kind", "mode", "trials", "wins", "legacy_wins_same", "pairs_up", "pairs_down",
        *("avg_" + key for key in metrics), "median_cell_rounds", "median_cell_questions")
writer = csv.DictWriter(sys.stdout, keys, lineterminator="\n")
writer.writeheader()
for (star, kind, mode), group in groups.items():
    legacy = groups[star, kind, "legacy"]
    assert group.keys() == legacy.keys(), (star, kind, mode)
    pairs = []
    for key, row in group.items():
        matched = legacy[key]
        assert row["n"] == matched["n"], key
        pairs.extend(zip(row["outcomes"], matched["outcomes"]))
    row = dict(star=star, kind=kind, mode=mode, trials=len(pairs),
               wins=sum(a == "W" for a, _ in pairs), legacy_wins_same=sum(b == "W" for _, b in pairs),
               pairs_up=sum(a == "W" and b != "W" for a, b in pairs),
               pairs_down=sum(a != "W" and b == "W" for a, b in pairs))
    for key, source in metrics.items():
        row["avg_" + key] = round(statistics.mean(float(r[source]) for r in group.values()), 2)
    for key in ("rounds", "questions"):
        row["median_cell_" + key] = round(statistics.median(float(r[key]) for r in group.values()), 2)
    writer.writerow(row)
