"""Validate the proposed MAP1 tables and estimate equipment progression from successful expeditions."""

import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
from random import Random
from statistics import median

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[2] / "data"
SEASONS = ("spring", "summer", "autumn", "winter")
SAMPLES = 10_000
MAX_TRIPS = 16


def read_json(name):
    return json.loads((DATA / name).read_text(encoding="utf-8-sig"))


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def amounts(text):
    result = {}
    for part in filter(None, text.split("|")):
        key, amount = part.split(":")
        count = int(amount)
        assert key not in result and count > 0, part
        result[key] = count
    return result


map1 = read_json("world_map1.json")
world = read_json("world_enemy_redesign.json")
nodes = {node["key"]: node | world["nodes"][node["id"]] for node in map1["nodes"]}
drops = {row["enemy_id"]: row for row in read_csv(HERE / "drops.csv")}
recipes = {row["equipment_id"]: row for row in read_csv(HERE / "recipes.csv")}
legacy = read_csv(HERE / "legacy-recipes.csv")
essences = read_json("essences.json")
essence_ids = {
    f"essence_{family['id']}_{stage['id']}"
    for family in essences["families"]
    for stage in essences["stages"]
}
essence_supply = defaultdict(set)
rare_supply = defaultdict(set)
seen_at = defaultdict(set)
for key, node in nodes.items():
    residents = {enemy for section in node["sections"] for enemy in section["pool"]}
    residents.update(enemy for battle in node["fixedBattles"].values() for enemy in battle["enemies"])
    residents.update(bounty["id"] for bounty in node["bounties"])
    for enemy in residents:
        seen_at[enemy].add(key)
assert drops.keys() == seen_at.keys()

high_grades = {"midboss", "boss", "optionalBoss", "bounty"}
for enemy, row in drops.items():
    assert set(row["sites"].split("|")) == seen_at[enemy], enemy
    assert row["grade"] == world["enemies"][enemy]["grade"]
    assert row["essence_id"] in essence_ids and int(row["essence_count"]) == 1
    pct = int(row["essence_pct"])
    essence_supply[row["essence_id"]].update(seen_at[enemy])
    assert pct in (70, 80, 90) and (pct == 90) == (row["grade"] in high_grades)
    if row["grade"] in high_grades:
        assert row["rare_id"] and 30 <= int(row["rare_pct"]) <= 50
    if row["rare_id"]:
        assert 0 < int(row["rare_pct"]) < 100 and int(row["rare_count"]) >= 1
        rare_supply[row["rare_id"]].update(seen_at[enemy])
assert len(rare_supply) == 10
assert all(sum(key in sites for sites in rare_supply.values()) <= 2 for key in nodes)

weapon = read_json("individual_equipment_v2.json")
armor = read_json("armor_equipment_v1.json")
retiring = {}
for enemy, _, pool in weapon["drops"] + armor["drops"]:
    if enemy in seen_at:
        retiring.update({id: enemy for id, _ in pool})
assert set(retiring).issubset(recipes.keys() | {"u_map1_thorn_crown"})
assert recipes["affinity_u_map1_thorn_crown"]["change"] == "move_drop"
gated_nodes = {
    "start": set("01 02 03 04 06 08 13".split()),
    "three_star1": set("01 02 03 04 06 08 13".split()),
    "valley_clear": nodes.keys() - {"15"},
    "castle_clear": nodes.keys(),
}
for id, row in recipes.items():
    need = amounts(row["materials"])
    assert int(row["gold"]) >= 0
    assert bool(need) == (row["series"] != "basic")
    if row["slot"] == "武器" and row["series"] == "basic":
        assert int(row["star"]) == 1
    gate = row["unlock"]
    if row["change"] == "move_drop" and gate != "castle_clear":
        assert gate == retiring[id], (id, gate, retiring[id])
    accessible = gated_nodes[gate] if gate in gated_nodes else seen_at[gate] | gated_nodes["start"]
    all_sites = set()
    for material in need:
        locations = (essence_supply | rare_supply)[material]
        assert accessible & locations, (id, material, gate)
        all_sites.update(locations)
    assert "|".join(sorted(all_sites)) == row["source_sites"]
assert set(rare_supply) <= {item for row in recipes.values() for item in amounts(row["materials"])}
assert len(recipes) == len(read_csv(HERE / "recipes.csv")) == 295
assert Counter(row["change"] for row in recipes.values()) == {
    "make_basic": 107, "retune": 90, "move_drop": 7, "convert_generic": 88, "add": 3,
}

materials = {row["id"] for row in read_csv(DATA / "materials.csv")} | essence_ids
assert len(legacy) == len({r["recipe_id"] for r in legacy}) == 94
for row in legacy:
    if row["scope"] == "MAP1":
        new = recipes[row["proposed_equipment_id"]]
        assert row["proposed_materials"] == new["materials"]
        assert row["proposed_gold"] == new["gold"]
    else:
        assert row["scope"] == "MAP1・MAP2"
        assert set(amounts(row["proposed_materials"])) <= materials
        assert any(key.startswith("map2_") for key in amounts(row["proposed_materials"]))
print(f"ドロップ {len(drops)}体・{len(nodes)}地点、製作 {len(recipes)}件、既存レシピの照合 {len(legacy)}件")

balance = read_json("balance.json")
scale = balance["gold_economy"]["scale"]
dungeons = {row["id"]: row for row in read_csv(DATA / "dungeons.csv")}
drop_table = {row["dungeon_id"]: row for row in read_csv(DATA / "drop_tables.csv")}
income = {int(row["dungeon_rank"]): float(row["run_income"]) * scale
          for row in read_csv(DATA / "economy_by_rank.csv")}


def expected_gold(key):
    node = nodes[key]
    source = node["source"]
    return (income[node["rank"]] * float(dungeons[source]["income_mul"])
            * float(drop_table[source]["gold_share_of_run_income"])
            * balance["loot"]["battle_gold_multiplier"])


def draws_for(formation, season):
    entries = []
    weights = []
    for count, weight in formation["counts"].items():
        patterns = [pattern for pattern in formation["patterns"] if pattern["count"] == int(count)]
        total = sum(pattern["weight"] for pattern in patterns)
        for pattern in patterns:
            chance = weight * pattern["weight"] / total
            variant = pattern["seasonal_variants"].get(season)
            replace = variant["chance"] if variant else 0
            entries.append(pattern["enemies"])
            weights.append(chance * (1 - replace))
            if replace:
                changed = pattern["enemies"].copy()
                changed[variant["slot"]] = variant["to"]
                entries.append(changed)
                weights.append(chance * replace)
    return entries, weights


formations = {
    (section["id"], season): draws_for(section["formation"], season)
    for node in nodes.values() for section in node["sections"] for season in SEASONS
}
enemy_rolls = {
    enemy: [(row["essence_id"], int(row["essence_pct"]) / 100, 1)]
    + ([(row["rare_id"], int(row["rare_pct"]) / 100, int(row["rare_count"]))]
       if row["rare_id"] else [])
    for enemy, row in drops.items()
}


def trip(route, rng):
    season = rng.choice(SEASONS)
    loot = Counter()
    for key in route:
        node = nodes[key]
        for section in node["sections"]:
            entries, weights = formations[(section["id"], season)]
            battles = rng.choices(entries, weights, k=section["battles"])
            for battle in battles:
                for enemy in battle:
                    for material, chance, count in enemy_rolls[enemy]:
                        if rng.random() < chance:
                            loot[material] += count
        for battle in node["fixedBattles"].values():
            for enemy in battle["enemies"]:
                for material, chance, count in enemy_rolls[enemy]:
                    if rng.random() < chance:
                        loot[material] += count
    return loot


def cost(id):
    row = recipes[id]
    return int(row["gold"]), amounts(row["materials"])


def percentiles(values):
    ordered = sorted(values)
    center = median(ordered)
    p90 = ordered[(len(ordered) * 9 - 1) // 10]
    return f"中央値 {format_trips(center)}、90%点 {format_trips(p90)}"


def format_trips(count):
    return f"{count:g}回" if count <= MAX_TRIPS else f"{MAX_TRIPS}回超"


def six_member_plan(post_unlock_route):
    first_routes = [("01","08"), ("01","13"), ("01","02")]
    weapon_ids = ["sword_t4","spear_t4","hammer_t4","staff_t4","tome_t4","bow_t4"]
    weapons = [cost(id) for id in weapon_ids]
    armor_gold = sum(cost(id)[0] for id in ("heavy_body_t4","medium_body_t4","light_body_t4")) * 2
    assert all(not cost(id)[1] for id in ("heavy_body_t4","medium_body_t4","light_body_t4"))
    starting_gold = (balance["new_game"]["gold"] * scale - 3300 - 2000
                     - cost("sword_t2")[0] - cost("light_body_t2")[0])
    with_materials, armor = [], []
    rng = Random(384)
    routes = (first_routes + [post_unlock_route] * MAX_TRIPS)[:MAX_TRIPS]
    revenues = [sum(map(expected_gold, route)) * .85 for route in routes]
    for _ in range(SAMPLES):
        stock = Counter()
        gold = starting_gold
        remaining = weapons.copy()
        weapons_at = armor_at = MAX_TRIPS + 1
        for i, (route, revenue) in enumerate(zip(routes, revenues), 1):
            gold += revenue
            stock.update(trip(route, rng))
            if i >= 2:
                for price, need in remaining.copy():
                    if gold >= price and all(stock[id] >= count for id, count in need.items()):
                        gold -= price
                        stock.subtract(need)
                        remaining.remove((price, need))
                if not remaining:
                    weapons_at = min(weapons_at, i)
                    if gold >= armor_gold:
                        armor_at = i
                        break
        with_materials.append(weapons_at)
        armor.append(armor_at)
    cash = starting_gold
    cash_only = []
    thresholds = (sum(price for price, _ in weapons), sum(price for price, _ in weapons) + armor_gold)
    for i, revenue in enumerate(revenues, 1):
        cash += revenue
        if i >= 2:
            while len(cash_only) < 2 and cash >= thresholds[len(cash_only)]:
                cash_only.append(i)
    print(f"追走 {'→'.join(post_unlock_route)} / ゴールドのみ {cash_only} / "
          f"主武器6本 {percentiles(with_materials)} / 胴6点込み {percentiles(armor)} / "
          f"主武器6本の6回以内 {sum(n <= 6 for n in with_materials)/SAMPLES:.1%}")


def castle_sword():
    route = ("01","08","15")
    price, need = cost("u_oathblade")
    rng = Random(315)
    net_gold = sum(map(expected_gold, route)) * .85
    completion = []
    for _ in range(SAMPLES):
        stock = Counter()
        for i in range(1, MAX_TRIPS + 1):
            stock.update(trip(route, rng))
            if net_gold * i >= price and all(stock[key] >= count for key, count in need.items()):
                completion.append(i)
                break
        else:
            completion.append(MAX_TRIPS + 1)
    print(f"黒騎士の誓剣 {percentiles(completion)} / 3回以内 {sum(n <= 3 for n in completion)/SAMPLES:.1%}")


if __name__ == "__main__":
    six_member_plan(("01","13"))
    six_member_plan(("01","02","03"))
    castle_sword()
    lure = next(row for row in read_csv(DATA / "items.csv") if row["id"] == "bounty_lure")
    for opportunities in (1, 2):
        for bonus in (0, float(lure["value"]) / 100):
            encounter = 1 - (1 - map1["bountyChance"] - bonus)**opportunities
            chance = encounter * .50
            print(f"賞金首 {opportunities}地点、香 +{bonus:.0%}: 1遠征 {chance:.2%}、中央値 "
                  f"{next(n for n in range(1, 100) if 1-(1-chance)**n >= .50)}回")
