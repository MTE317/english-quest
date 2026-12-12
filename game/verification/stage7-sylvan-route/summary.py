"""Report a matched path comparison. All amounts come from actual campaign logs."""
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1])
runs = {}
for label in ("current", "authored"):
    raw = json.loads((root / f"route-sylvan-{label}.json").read_text())
    result = raw["results"]["finalAffinityMain"]
    (runs[label],) = result["runs"]
    assert raw["seedStart"] == 1 and result["rate"] == .8
    assert runs[label]["final"]["diaryHours"] == 0
    assert runs[label]["stage7"]["mode"] == "three"


def sylvan(run):
    return next(s for s in run["bossStates"] if any(
        e["monsterId"] == "map2_gate_sylvan" for e in s["battle"]["enemies"]))


first_current, first_authored = map(sylvan, runs.values())
for key in ("site", "trip", "battleNumber", "game"):
    assert first_current[key] == first_authored[key], f"Unmatched input at first Sylvan: {key}"
for key, value in first_current["battle"].items():
    if key != "enemies":
        assert value == first_authored["battle"][key], f"Different battle state before intervention: {key}"
for current, authored in zip(first_current["battle"]["enemies"], first_authored["battle"]["enemies"], strict=True):
    assert current.keys() == authored.keys()
    for key in current:
        if key != "skillProfile":
            assert current[key] == authored[key], f"Unexpected difference in enemy state: {key}"
    if current["monsterId"] == "map2_gate_sylvan":
        assert current["skillProfile"] != authored["skillProfile"]

def brief(run):
    f = run["final"]
    eco = f["economy"]
    seen = {}
    for row in run["stage7"]["sustain"]:
        matched = re.match(r"map[1-5]", row["site"])
        if matched:
            seen.setdefault(matched[0], row["battle"])
    return {
        "battles": run["battles"], "wins": run["wins"], "questions": run["asked"],
        "trips": run["trips"], "retreats": run["retreats"], "wipes": run["wipes"],
        "clearedGateAt": (run["milestones"].get("3") or {}).get("battle"), "firstFightByMap": seen,
        "level": f["level"], "rank": f["rank"], "fame": f["fame"], "gold": f["gold"],
        "pendingGold": f["pendingGold"], "remainingApParty": sum(f["ap"]),
        "battleGoldRecorded": eco.get("battleRewards", {}).get("gold", 0),
        "itemShopGoldChange": eco.get("buyItems", {}).get("gold", 0),
        "enhancementGoldChange": eco.get("enhance", {}).get("gold", 0),
        "saleGoldRecorded": eco.get("sellGear", {}).get("gold", 0),
    }

print(json.dumps({"firstPairedSylvanBattle": first_current["battleNumber"],
                  "runs": {label: brief(run) for label, run in runs.items()}},
                 indent=2, ensure_ascii=False))
