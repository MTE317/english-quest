"""Create the conditional follow-up set from a static inventory and smoke log."""
import collections
import json
import sys

authored = collections.defaultdict(set)
observed = collections.defaultdict(set)
with open(sys.argv[1], encoding="utf-8") as rows:
    for line in rows:
        row = json.loads(line)
        if row["phase"] != 2:  # generated special actions are tested separately
            authored[row["id"]].add(row["skill"]["name"])
with open(sys.argv[2], encoding="utf-8") as rows:
    for line in rows:
        row = json.loads(line)
        if row["type"] == "formation":
            for mid, names in row["actions"].items():
                observed[mid].update(names)
print(json.dumps(
    {mid: sorted(names - observed[mid]) for mid, names in authored.items()
     if names - observed[mid]},
    ensure_ascii=False, indent=2,
))
