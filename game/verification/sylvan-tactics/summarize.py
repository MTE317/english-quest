"""Build a compact reproducible summary, not a replacement for raw route logs."""
import json
from pathlib import Path
import sys

root = Path(sys.argv[1])
result = {"campaigns": [], "paired": []}
for rate in (65, 80, 95):
    for mode in ("baseline", "supply", "hold", "both"):
        (case,) = json.loads((root / f"{mode}-{rate}.json").read_text())["results"].values()
        (r,) = case["runs"]
        states = [s for s in r["bossStates"] if any(
            e["monsterId"] == "map2_gate_sylvan" for e in s["battle"]["enemies"])]
        start = states[0]["game"] if states else None
        result["campaigns"].append(dict(
            rate=rate, policy=mode, battles=r["battles"], expeditions=r["trips"],
            questions=r["asked"], wipes=r["wipes"], retreats=r["retreats"],
            firstGateClear=(r["milestones"].get("3") or {}).get("battle"),
            reachedMaps=sorted({x["depart"].split("_")[0] for x in r["route"] if x.get("depart")}),
            sylvanAttempts=len(states),
            firstSylvanHP=[m["hp"] for m in start["party"]] if start else None,
            firstSylvanItems=start["items"] if start else None,
            firstSylvanBattle=states[0]["battleNumber"] if start else None,
        ))
    for s in json.loads((root / f"replay-{rate}.json").read_text()):
        result["paired"].append(dict(seed=s["seed"], rate=rate, battle=s["battleNumber"], jobs=s["jobs"],
            startingItems=s["startingItems"], startHP=s["rows"][0]["entry"],
            comparisons=[dict(mode=row["mode"], outcome=row["outcome"], rounds=row["rounds"],
                questions=row["questions"], correct=row["correct"], enemyHP=sum(row["remainingEnemy"]),
                partyMp=sum(row["remainingMp"]), actions=row["choices"],
                releases=[x for x in row["release"] if s["battleNumber"] == 59 and "森王の震撃" in x["actions"]]) for row in s["rows"]]))
print(json.dumps(result, ensure_ascii=False, indent=2))
