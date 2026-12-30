"""Check this design snapshot against itself and the world enemy IDs. Python 3.9+."""
import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[2] / "data"


def read(name, size):
    with (HERE / (name + ".csv")).open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == size, (name, len(rows))
    for i, row in enumerate(rows, 2):
        assert None not in row and None not in row.values(), (name, i)
    return rows


def key(row):
    return row["敵ID"], row["★"]


def index(rows, *columns):
    result = {}
    for row in rows:
        k = tuple(row[c] for c in columns)
        assert k not in result, k
        result[k] = row
    return result


def world_names():
    names = {}
    for path in [DATA / "world_enemy_redesign.json", *DATA.glob("world_map*.json")]:
        obj = json.loads(path.read_text(encoding="utf-8-sig"))
        for uid, enemy in obj.get("enemies", {}).items():
            names[uid] = enemy["name"]
    star1 = json.loads((DATA / "world_star1_encounters.json").read_text(encoding="utf-8-sig"))
    for enemy in [star1["oldRoad"]["boss"], *(v["enemy"] for v in star1["strongEncounters"].values())]:
        names[enemy["id"]] = enemy["name"]
    return names


def check_profiles(profiles, individuals):
    names = world_names()
    assert len({uid for uid, star in profiles}) == 669
    assert {k for k, p in profiles.items() if p["個別設計番号"]} == set(individuals)
    for (uid, star), p in profiles.items():
        assert names.get(uid) == p["敵名"], (uid, star)
        assert 1 <= int(star) <= 12 and 0 <= int(p["回避率%"]) <= 60
        int(p["物理命中補正pt"])
        for field in ("HP", "STR", "MAG", "DEF", "RES", "SPD"):
            assert int(p["比較元" + field]) >= 0 and int(p["STEP1案" + field]) >= 0
        if (uid, star) in individuals:
            s = individuals[uid, star]
            assert (s["番号"], s["敵名"], s["行動枠"]) == (p["個別設計番号"], p["敵名"], p["行動数"])
    status = index(read("boss-status", 128), "敵ID", "★")
    for k, s in status.items():
        tiers = list(s.values())[3:]
        assert len(tiers) == 20 and set(tiers) <= set("★◎〇△×"), k
    for change in read("boss-status-changes", 17):
        assert status[key(change)][change["状態異常"]] == change["変更後"]
    return set(status)


def check_ordinary(profiles, individuals):
    enemies = read("ordinary", 483)
    assert Counter(x["区分"] for x in enemies) == {"通常": 456, "強敵": 27}
    skills = index(read("skills", 1312), "敵ID", "技ID案")
    counts = Counter(z for z, skill in skills)
    passives = {r["ID"] for r in read("passives", 48)}
    assert set(counts) == {x["敵ID"] for x in enemies}
    slots = set()
    for row in enemies:
        uid = row["敵ID"]
        if uid == "map11_zelios":
            assert row["主能力ID"] == "S02" and "分裂" in row["特殊行動"]
        else:
            assert row["主能力ID"] in passives | {"—"}, uid
        assert counts[uid] == int(row["技枠"]), uid
        for star in row["出現★"].split("・"):
            assert profiles[uid, star]["敵名"] == row["敵名"]
            slots.add((uid, star))
    formations = index(read("encounters", 2100), "ダンジョンID", "区間", "編成ID")
    later = set()
    for r in read("individual-formations", 281):
        ids = r["敵ID"].split("|")
        present = {profiles[z, r["★"]]["個別設計番号"] for z in ids}
        assert set(r["対象の番号"].split("・")) == present - {""}, r["対象の番号"]
        if r["区分"] == "通常戦":
            k = r["地点ID"], r["区間・地点区分"], r["編成ID・前回番号"]
            assert formations[k]["敵ID"] == r["敵ID"], k
            later.add(k)
    assert later == {k for k, r in formations.items() if r["変更"] == "保留"}
    sums = Counter()
    changed = set()
    for k, row in formations.items():
        ids = row["敵ID"].split("|")
        assert len(ids) == int(row["敵数"]), k
        actions = sum(int(profiles[z, row["★"]]["行動数"]) for z in ids)
        if k not in later:
            assert actions == int(row["開幕行動枠計"]), k
        for label in ("現行確率(%)", "提案確率(%)"):
            rate = Decimal(row[label])
            assert 0 <= rate <= 100
            sums[k[:2], label] += rate
        if row["変更"] not in ("維持", "保留"):
            changed.add(k[:2])
    assert len(sums) == 468 and all(x == 100 for x in sums.values())
    assert len(changed) == 67
    return slots


def check_bosses(profiles):
    review = {r["配置"]: r for r in read("boss-review", 145)}
    assert set(review) == {f"E{i:03}" for i in range(1, 146)}
    text = (HERE / "boss-actions.md").read_text(encoding="utf-8")
    assert Counter(re.findall(r"^\| \*\*(E\d{3}) ", text, re.M)) == Counter(review.keys())
    actors = defaultdict(list)
    counts = Counter()
    slots = set()
    for row in read("boss-actors", 154):
        k = row["配置"]
        assert review[k]["★"] == row["★"]
        assert profiles[key(row)]["敵名"] == row["主役個体"]
        codes = row["コード"].split()
        assert len(codes) == len(set(codes)) == int(row["枠数"]) <= 2
        counts.update(codes)
        actors[k].append(row["敵ID"])
        slots.add(key(row))
    assert sum(counts.values()) == 119
    assert counts == Counter({r["ID"]: int(r["枠数"]) for r in read("boss-passives", 62)})
    assert set(actors) == set(review)
    sums = Counter()
    sizes = Counter()
    forms = index(read("boss-formations", 1078), "配置", "階", "初期敵ID")
    for (k, floor, roster), r in forms.items():
        ids = roster.split("|")
        assert ids[:len(actors[k])] == actors[k] and r["★"] == review[k]["★"], k
        assert sum(int(profiles[z, r["★"]]["行動数"]) for z in ids) == int(r["初期行動数"]), k
        sums[k, floor] += Decimal(r["条件付き確率%"])
        sizes[k] += 1
    assert len(sums) == 205 and all(abs(x - 100) < Decimal("0.00001") for x in sums.values())
    assert all(sizes[k] == int(r["編成数"]) for k, r in review.items())
    special = index(read("special", 33), "配置ID")
    assert set(special) == set(index(read("graphics", 33), "配置ID"))
    for (k,), r in special.items():
        assert actors[k] == r["敵ID"].split("／"), k
        hp = sum(int(profiles[z, review[k]["★"]]["STEP1案HP"]) for z in actors[k])
        assert hp == int(r["総HP"]), k
        ratio = r["割合％（別ゲージは前段）"]
        if ratio:
            threshold = int(r["閾値HPまたは前段HP"])
            assert threshold == hp * int(ratio) // 100, k
            if r["仕組み"] == "別ゲージ":
                assert threshold + int(r["後段HP"]) == hp
    return slots


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--differences", action="store_true", help="Show STEP1 and individual stat differences")
    args = parser.parse_args()
    profiles = index(read("profiles", 773), "敵ID", "★")
    individuals = index(read("individuals", 71), "敵ID", "★")
    if args.differences:
        fields = dict(HP="HP", STR="物攻", MAG="魔攻", DEF="物防", RES="魔防", SPD="速度")
        for k, row in individuals.items():
            differences = []
            for stat, label in fields.items():
                initial = profiles[k]["STEP1案" + stat]
                if initial != row[label]:
                    differences.append(f"{stat} {initial} → {row[label]}")
            if differences:
                print(row["番号"], row["敵名"], "★" + row["★"], *differences)
    statuses = check_profiles(profiles, individuals)
    ordinary = check_ordinary(profiles, individuals)
    bosses = check_bosses(profiles)
    assert bosses - set(individuals) == statuses
    assert ordinary | bosses | set(individuals) == set(profiles)
    for f in HERE.glob("*.md"):
        for link in re.findall(r"\]\(([^)]+)\)", f.read_text(encoding="utf-8")):
            if not link.startswith(("https://", "#")):
                assert (HERE / link.split("#")[0]).is_file(), (f, link)
    print("OK: 669 enemies / 773 profiles / 1312 skills / 2100 formations / 145 boss placements / 1078 lineups")


if __name__ == "__main__":
    main()
