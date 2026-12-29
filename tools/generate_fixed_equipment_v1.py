#!/usr/bin/env python3
"""Project reviewed A2 evidence to compact runtime assets; --check for CI."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "docs/design/equipment-magic-stones-20261229/drop-quality-a2-a4/a2/evidence.zip"
TARGET = ROOT / "data/fixed_equipment_v1"
SHA256 = "c6b4f3d1578f9e6d2643215659733b62d998988ed8da63ed69763684fab3f7d7"
CATS = {"武器":"weapon", "防具":"armor", "盾":"shield", "マント":"cloak", "アクセサリー":"accessory"}
COUNTS = {"weapon":260,"armor":162,"shield":60,"cloak":129,"accessory":233}

def subtype(row, cat):
    fixed = row["fixed"]
    if cat == "weapon":
        return fixed["type"]
    if cat in ("armor", "shield"):
        return fixed["group"]
    if cat == "cloak":
        return "cloak"
    # A3/A4: static classification resolved here, not from localized labels at runtime.
    name = row["name"]
    if name.endswith("指輪"):
        return "ring"
    if name.endswith(("腕輪", "足輪")):
        return "bracelet"
    if name.endswith("首飾り"):
        return "necklace"
    return "charm"

def project(row):
    cat = CATS[row["category"]]
    assert row["base"] == row["quality_base"][0]
    return dict(id=row["id"], name=row["name"], category=cat, slot=row["slot"],
                series=row["series"], star=row["star"], requiredLevel=row["required_lv_reference"],
                subtype=subtype(row, cat), legacySourceId=row["source_v3_id"],
                qualityBase=row["quality_base"], fixed=row["fixed"])

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with zipfile.ZipFile(EVIDENCE) as archive:
        raw = archive.read("quality-a2-candidate.json")
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("A2 approved source changed: review before regenerating")
    src = json.loads(raw)
    rows = [project(row) for row in src["models"]]
    assert len(rows) == len({row["id"] for row in rows}) == 844
    assert len({row["series"] for row in rows}) == 100
    for category, n in COUNTS.items():
        group = [row for row in rows if row["category"] == category]
        assert len(group) == n
        # One model per line keeps reviews and future updates manageable.
        val = '{"schema":"fixed-equipment-v1","source_sha256":"'+SHA256+'","category":"'+category+'","models":[\n'
        val += ",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in group)
        val += "\n]}\n"
        out = TARGET / f"{category}.json"
        if args.check:
            if out.read_bytes() != val.encode("utf-8"):
                raise ValueError(f"Out-of-date runtime projection: {out}")
        else:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(val.encode("utf-8"))
    print(f"Verified {len(rows)} models, {len(rows)*4} quality configurations, source SHA256 {SHA256}")

if __name__ == "__main__":
    main()
