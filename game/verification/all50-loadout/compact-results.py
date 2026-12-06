"""Write a compact, reviewable single-factor comparison table from completed JSON matrices."""
import argparse
import csv
import json
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument("files", nargs="+", type=Path)
p.add_argument("--out", type=Path, required=True)
a = p.parse_args()

with a.out.open("w", newline="") as f:
    table = csv.writer(f, lineterminator="\n")
    table.writerow([
        "matrix","base","accuracy","job","reference_job","trials","wins","reference_wins",
        "questions_median","reference_questions_median","common_wins","mean_paired_question_delta",
        "mean_survivors","mean_after_mitigation_damage_received","mean_focus_damage","rejected","turn_cap",
        "most_used_skill","most_used_skill_uses","equipped_ultimate","distinct_skills_executed"
    ])
    total = 0
    coverage = set()
    for fn in a.files:
        d = json.loads(fn.read_text())
        for accuracy, rows in d["results"].items():
            if set(rows) != set(d["jobs"]):
                raise ValueError(f"Matrix incomplete: {fn}, {accuracy}")
            for id,r in rows.items():
                acts = [(k,v) for k,v in r["uses"].items() if k not in {"attack","item","landing"}]
                best = acts[0] if acts else ("",0)
                table.writerow(
                    [fn.stem.removeprefix("job-balance-"),{"3452067": "deb71a6"}.get(d["base"][:7], d["base"][:7]),accuracy,id,r["ref"],r["runs"],
                     r["win"],r["compared"]["win"],r["questions"],r["compared"]["questions"],
                     r["pairedWinningCases"],r["deltaQuestions"],r["survivors"],r["damageTaken"],
                     r["slotDamage"],r["rejected"],r["cap"],*best,r["loadout"]["ultimate"],len(acts)])
                total += r["runs"]
                coverage.update(k for k,_ in acts)
print(f"matched rows={total}; unique manually executed skill IDs={len(coverage)}")
