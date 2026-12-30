#!/usr/bin/env python3
"""Project reviewed A2 evidence with V6 weapons and STEP7 defenses to compact runtime assets; --check for CI."""
import argparse
import hashlib
import json
import re
import unicodedata
from pathlib import Path
import zipfile

from defense_step7 import apply_defense

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "docs/design/equipment-magic-stones-20261229/drop-quality-a2-a4/a2/evidence.zip"
TARGET = ROOT / "data/fixed_equipment_v1"
NAMES = TARGET / "names.json"
SHA256 = "c6b4f3d1578f9e6d2643215659733b62d998988ed8da63ed69763684fab3f7d7"
CATS = {"武器":"weapon", "防具":"armor", "盾":"shield", "マント":"cloak", "アクセサリー":"accessory"}
COUNTS = {"weapon":817,"armor":200,"shield":60,"cloak":141,"accessory":239}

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

def apply_names(rows, overlay):
    """Only override display names after projecting all stats and variants."""
    if overlay.get("schema") != "fixed-equipment-names-v1" or not isinstance(overlay.get("names"), dict):
        raise ValueError("Invalid fixed equipment naming manifest")
    names = overlay["names"]
    ids = {row["id"] for row in rows}
    if set(names) != ids:
        raise ValueError(f"Names must cover every fixed model exactly: missing={sorted(ids-set(names))}, extra={sorted(set(names)-ids)}")
    seen = {}
    for row in rows:
        name = names[row["id"]]
        if (not isinstance(name, str) or not 2 <= len(name) <= 12 or name != name.strip()
                or any(unicodedata.category(ch).startswith("C") for ch in name)
                or re.search(r"[（(][12１２]手[）)]|[+＋][0-3０-３]$", name)):
            raise ValueError(f"Invalid display name: {row['id']} {name!r}")
        normalized = unicodedata.normalize("NFKC", name).casefold()
        if normalized in seen:
            raise ValueError(f"Duplicate display name {name}: {seen[normalized]} / {row['id']}")
        seen[normalized] = row["id"]
    # In particular, subtype() for accessories uses the original A2 names.
    # Localized renaming must never reclassify a ring, bracelet, necklace, etc.
    return [{**row, "name": names[row["id"]]} for row in rows]


def weapon_variants(rows):
    # V6 uses the same star and quality of an A2 weapon. Extra stats have
    # separate source curves, not a percentage of the weapon's attack.
    bases = {(row["series"], row["star"]): row for row in rows}
    sources = {"def": "shield", "res": "light_body", "hp": "acc_stat_hp", "mp": "acc_stat_mp"}
    stats = {"weapon": "w", "spell": "p", "scythe_spell": "k", "mnd": "m", "mp": "b"}
    traits = {"weight": "t", "spd_pct": "s", "hit_pp": "h", "crit_pp": "c"}
    variants = json.loads((TARGET / "weapon_series_v6.json").read_text(encoding="utf-8"))

    def scale(value, percent):
        return max(1, (value * percent + 50) // 100)

    for variant in variants:
        a = variant["adjust"]
        series = f'{variant["base"]}_v6_{variant["index"]}'
        for star in variant["stars"]:
            base = bases[variant["base"], star]
            fixed = dict(base["fixed"])
            for key, code in traits.items():
                fixed[key] += a.get(code, 0)
            fixed.update(series_name=variant["name"], variance_pct=a.get("v", 5))
            if "c" in a:
                fixed.update(crit_bonus_pp=a["c"])
            if "all" in a:
                fixed.update(hands=2, dual_eligible=False, normal_all_pct=a["all"])
            if "ev" in a:
                fixed.update(eva_pp=a["ev"])
            qualities = []
            for q, profile in enumerate(base["qualityBase"]):
                values = {k: scale(v, 100 + a.get(stats[k], 0)) for k, v in profile.items()}
                for key, source in sources.items():
                    if key in a:
                        values[key] = scale(bases[source, star]["qualityBase"][q][key], a[key])
                qualities.append(values)
            yield dict(base, id=f"{series}_s{star}", series=series, fixed=fixed, qualityBase=qualities)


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
    rows += list(weapon_variants(rows))
    assert len(rows) == len({row["id"] for row in rows}) == 1401
    assert len({row["series"] for row in rows}) == 179
    apply_defense(rows)
    assert len(rows) == len({row["id"] for row in rows}) == 1457
    assert len({row["series"] for row in rows}) == 188
    rows = apply_names(rows, json.loads(NAMES.read_text(encoding="utf-8")))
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
