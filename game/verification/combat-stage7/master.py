#!/usr/bin/env python3
"""Build the Stage 7 review master. Never imported by the public game."""
import argparse
import csv
import hashlib
import json
import subprocess
from pathlib import Path

from skill_master import build_skill_master

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
STATS = "hp mp str dex mag mnd def res spd luk".split()
BASELINE = "e8f86fcb978639828b6ce47f3bc0de7f4c20f120"

# Pending decisions are kept separate from the selected prototype values.
RULES = {
    "capacity": {"active": 15, "passive": 15, "ultimates": 3, "inheritanceSurcharge": 0,
                 "rankSurcharge": 0, "initialFullCandidate": True, "gearBonusCandidate": False},
    "ultimate": {"costEx": 100, "maxEx": 100, "scope": "character", "maxLevel": 1},
    "ap": {"income": "live", "acquireB": [10, 15, 25, 35, 60], "upgradeB": [10, 15, 25, 35],
           "ultimateGateCandidate": {"sameJobInvestment": 80, "minimumSkills": 3,
                                     "requiresActiveAndPassiveWhenAvailable": True}},
    "mpGrowth": {"base": 12, "gradeFlat": 6, "levelSlopeBase": 1.2, "levelSlopePerGrade": 0.3,
                 "gradeValues": {"A": 4, "B": 3, "C": 2, "D": 1}, "round": "nearest"},
    "battle": {"partySize": 6, "enemyLimit": 8, "weightSystem": "C", "equipmentAptitude": False,
               "fixedWeaponSkillWeaponShare": 0.5, "directEnemyFloor": 0.08,
               "damageGroupCaps": {"offense": 1.0, "element": 1.5, "conditional": 1.0},
               "effectCaps": {"normal": 1.0, "weaponSkill": 0.4, "magic": 0.4, "weaponType": 0.6,
                              "generic": 0.6, "element": 1.5, "species": 0.6, "status": 0.6,
                              "otherConditional": 1.0},
               "statCaps": {"permanentUp": 1.0, "temporaryUp": 1.0, "ordinaryDown": 0.5,
                            "bossDown": 0.3},
               "defenseCaps": {"defPenetration": 0.7, "resPenetration": 0.5, "elementResist": 0.8,
                               "directMitigation": 0.7, "evade": 0.6, "barrier": 0.5,
                               "overhealBarrier": 0.2},
               "critCaps": {"chance": 0.85, "multiplier": 3},
               "reactionBudgets": {"followupPerAction": 1, "counterPerRound": 1, "coverPerRound": 1},
               "normalStatusCaps": {"poison": [0.2, 0.6], "burn": [0.2, 0.6], "bleed": [0.25, 0.6],
                                    "blind": [0.2, 0.6], "bind": [0.15, 0.5], "weaken": [0.2, 0.5],
                                    "silence": [0, 0.4], "seal": [0, 0.4], "toxic": [0.15, 0.3],
                                    "paralysis": [0.1, 0.25], "stun": [0.1, 0.25], "freeze": [0.1, 0.25],
                                    "sleep": [0, 0.25], "petrify": [0, 0], "doom": [0, 0],
                                    "curse": [0, 0], "fear": [0, 0], "confusion": [0, 0],
                                    "charm": [0, 0], "taunt": [0, 0]},
               "statusFinalChance": 0.95, "bossStatusScale": 0.75, "bossControlScale": 0.45,
               "heal": {"permanent": 1.0, "conditional": 0.5, "outgoing": 1.5, "incoming": 0.5,
                        "weaponSupport": 0.5, "supportCapMnd": 0.35},
               "mp": {"normalCorrectRecovery": 0.1, "automaticPerActionCap": 0.05, "discountCap": 0.5},
               "duration": {"defaultTargetActions": 3, "sameSourceExtensionMultiplier": 2}},
}
COMPARISONS = {
    "magicCap": [0.4, 0.6, 0.8, "costSeparate", "sourceCaps", "noExtraCostIfCapped"],
    "healCap": [1, 1.5, "sourceCaps", "shiftToMnd", "splitImmediatePeriodic", "overhealBarrier"],
    "mpGeneration": ["unlimited", "perBattle", "perExpedition", "personal", "shared", "transferOnly"],
    "expeditionMpBudgetFraction": [0.25, 0.5, 1],
    "legacyPostBattleMp": ["keepExisting", "equippedOnly", "offForSensitivity"],
    "legacyExplorePassives": ["keepExisting", "alchemyCandidate"],
    "neutralDefense": ["actionDomain", "res"], "protectionAbility": ["mag", "mnd"],
    "wideNormalStatus": ["mainTargetOnly", "eachTargetWithFalloff"],
    "qigongEquipment": [0, 0.4, 0.75], "trapEquipment": [0, 0.75],
}
SOURCES = [
    "docs/design/job-growth-capacity-ultimate-20261212/job-growth.csv",
    "docs/design/job-growth-capacity-ultimate-20261212/README.md",
    "docs/design/job-growth-capacity-ultimate-20261212/active-capacity-v3-proposal.csv",
    "docs/design/job-growth-capacity-ultimate-20261212/passive-v3-proposal.csv",
    "docs/design/job-growth-capacity-ultimate-20261212/ultimate-v3.csv",
    "docs/design/active-v3-performance-20261212/active-v3-proposal.csv",
    "docs/design/skill-design-v2-20261212.csv",
    "docs/design/ap-progression/skill-ap-ledger.csv",
    "docs/design/combat-integration/README.md",
    "docs/design/combat-integration/skill-design-ledger.csv",
    "docs/design/combat-integration/skill-runtime-ledger.csv",
    "docs/design/combat-integration/affix-effect-ledger.csv",
    "docs/design/equipment-redesign-20261212/star1-equipment.csv",
    "docs/design/equipment-redesign-20261212/star2-7-equipment.md",
    "docs/design/equipment-redesign-20261212/accessories.md",
    "docs/design/equipment-redesign-20261212/affix-proposal.csv",
    "docs/design/integrated-builds-v3-20261212/build-profiles.json",
    "game/verification/equipment-weight/equipment.csv", "data/status_effects.csv",
    "data/balance.json", "data/combat_rules.json", "data/jobs.csv",
    "data/jobs_mid.csv", "data/jobs_advanced.csv",
]


def csv_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def jobs_master(root):
    live = {}
    for suffix in ("", "_mid", "_advanced"):
        for row in csv_rows(root / f"data/jobs{suffix}.csv"):
            job = row["id"]
            if job in live:
                raise ValueError(f"Duplicate runtime job {job}")
            live[job] = row
    weights = read_json(root / "data/balance.json")["equipment_weight"]["caps"]
    current = read_json(root / "data/combat_rules.json")
    grades = {row["id"]: row["grades"] for row in current["jobGrades"]}
    mnd = dict(current["healing"]["jobGrades"])
    jobs = {}
    growth_source = root / SOURCES[0]
    for row in csv_rows(growth_source):
        job = row["job_id"]
        if job in jobs or job not in live or row["name"] != live[job]["name"]:
            raise ValueError(f"Unmatched growth identity for {job}")
        old = {stat: row[f"current_{stat}"] for stat in STATS}
        new = {stat: row[f"proposal_{stat}"] for stat in STATS}
        if set(old.values()) - set("ABCD") or set(new.values()) - set("ABCD"):
            raise ValueError(f"Invalid grade for {job}")
        if sum(old[s] != new[s] for s in STATS) != int(row["changed_grades"]):
            raise ValueError(f"Growth change count disagrees for {job}")
        if any(old[k] != v for k, v in {**grades[job], "mnd": mnd[job]}.items()):
            raise ValueError(f"Live growth source changed for {job}")
        cap = int(row["weight_cap"])
        if cap != weights[job]:
            raise ValueError(f"Weight cap conflict for {job}")
        jobs[job] = {"id": job, "name": row["name"], "tier": live[job]["tier"],
                     "grades": new, "runtimeGrades": old, "weightCap": cap}
    if len(jobs) != 50 or jobs.keys() != live.keys() or jobs.keys() != weights.keys():
        raise ValueError("Expected exact 50-job identity and weight coverage")
    return jobs


def build_master(root):
    jobs = jobs_master(root)
    skill = build_skill_master(root)
    gear = json.loads(subprocess.check_output(["node", str(HERE / "gear-master.mjs"), str(root)],
                                              encoding="utf-8"))
    statuses = {row["id"] for row in csv_rows(root / "data/status_effects.csv")}
    if statuses != RULES["battle"]["normalStatusCaps"].keys():
        raise ValueError("Status table differs from candidate caps; re-audit the new status")
    return {"schemaVersion": 1, "baseline": BASELINE, "publicEnabled": False,
            "sourceSha256": {path: hashlib.sha256((root / path).read_bytes()).hexdigest()
                             for path in SOURCES},
            "jobs": jobs, "rules": RULES, "comparisons": COMPARISONS, **skill, **gear}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    master = build_master(args.root.resolve())
    result = json.dumps(master, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    if args.output:
        args.output.write_text(result, encoding="utf-8")
    else:
        print(result, end="")


if __name__ == "__main__":
    main()
