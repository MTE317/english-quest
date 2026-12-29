"""Build the read-only UI index from the A4 evidence ZIP (no source code executed)."""
import argparse
import csv
import json
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent
evidence = root.parent.parent / "equipment-magic-stones-20261229/drop-quality-a2-a4/a4/evidence.zip"
out = root / "a4-ui-data.json"

with zipfile.ZipFile(evidence) as archive:
    def rows(prefix):
        name = next(p for p in archive.namelist() if p.startswith(f"drop_a4/{prefix}_") and p.endswith(".csv"))
        return list(csv.DictReader(archive.read(name).decode("utf-8-sig").splitlines()))

    sites = [
        dict(id=r["id"], name=r["name"], star=int(r["star"]), battles=int(r["planned_battles"]),
             gold={k: int(r[k + "_gold"]) for k in ["category", "precise", "quantity", "quality"]})
        for r in rows("03")
    ]
    targets = [
        dict(star=int(r["star"]), id=r["kind"], name=r["name"], category=r["category"],
             multiplier=int(r["multiplier"]))
        for r in rows("04") if r["precise_available"].lower() == "true"
    ]
    parts = {"head": "頭", "body": "胴", "arm": "腕"}
    weights = {"light": "軽装", "medium": "中装", "heavy": "重装"}
    for r in rows("07"):
        if r["available"].lower() == "true":
            targets.append(dict(star=int(r["star"]), id=r["weight"] + ":" + r["part"],
                                name=weights[r["weight"]] + "・" + parts[r["part"]], category="armor",
                                multiplier=int(r["multiplier"])))

assert len(sites) == 123 and len(targets) == 416
content = json.dumps(dict(sites=sites, targets=targets), ensure_ascii=False, separators=(",", ":")) + "\n"
parser = argparse.ArgumentParser()
parser.add_argument("--check", action="store_true")
if parser.parse_args().check:
    assert out.read_text() == content, "A4 UI index differs from source evidence"
else:
    out.write_text(content)
