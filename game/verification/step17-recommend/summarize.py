"""Derive aggregate evidence; pair every measured arm with the old scorer arm."""
import csv
import json
import statistics
import sys
from collections import defaultdict

groups = defaultdict(dict)
for line in open(sys.argv[1], encoding="utf-8"):
    row = json.loads(line)
    if "result" not in row:
        continue
    group = row["source"], row["battle"], row["id"], row["kind"], row["arm"]
    key = row.get("role"), row["seed"]
    if key in groups[group]:
        raise ValueError(f"duplicate condition {group} / {key}")
    groups[group][key] = row
out = csv.writer(sys.stdout, lineterminator="\n")
out.writerow(["seed", "town_after_battle", "site", "trial", "arm", "n", "wins_or_clears", "wipes",
              "mean_questions", "mean_hp_spent", "mean_mp_spent", "knockouts", "paired_mean_questions_vs_old",
              "lower_questions", "same_questions", "higher_questions"])
for group, measured in sorted(groups.items()):
    old = groups[(*group[:-1], "prior")]
    if set(old) != set(measured):
        raise ValueError(f"incomplete or unpaired condition {group}")
    rows = list(measured.values())
    differences = [v["questions"] - old[k]["questions"] for k, v in measured.items()]
    out.writerow([*group, len(rows), sum(r["result"] in ("win", "clear") for r in rows),
        sum(r["result"] in ("loss", "wipe") for r in rows), round(statistics.mean(r["questions"] for r in rows), 2),
        round(statistics.mean(r["hpSpent"] for r in rows), 2), round(statistics.mean(r["mpSpent"] for r in rows), 2),
        sum(r["knockouts"] for r in rows), round(statistics.mean(differences),2),
        sum(n < 0 for n in differences), sum(n == 0 for n in differences), sum(n > 0 for n in differences)])
