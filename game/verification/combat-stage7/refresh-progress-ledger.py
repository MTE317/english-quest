"""Build the exact redesign inventory. Evidence is scoped; old ID matches alone are not implementations."""
import argparse
import collections
import csv
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DESIGN = ROOT / "docs" / "design"
COUNTS = {
    "job": 50, "active": 461, "passive": 338, "ultimate": 50, "common": 0,
    "equipment": 758, "affix_family": 56, "affix_effect": 181,
    "normal": 168, "seasonal": 10, "strong": 11, "bounty": 19, "boss": 28,
    "affinity": 236, "formation": 521, "dungeon": 45,
}
STATES = (
    "未実装", "部分実装", "実装済み・未検証", "実装済み・テスト済み",
    "実戦発動確認済み", "本番反映済み", "設計矛盾・判断待ち",
)
EXACT_SKILLS = {
    "V2-white_mage-A09": ("#530", "即時回復・MP/AP・対象・呪い"),
    "V2-black_mage-A10": ("#534", "自己MAG・3行動・MP/AP"),
    "V2-druid-A06": ("#534", "MND継続回復・対象3行動・MP/AP、発動時点は試作仮定"),
    "V2-elementalist-A11": ("#535", "敵全体・水MAG・Lv/APと実消費"),
    "V2-summoner-A09": ("#535", "水MAG・命中／無効・SPD低下・3対象行動・MP/AP"),
}
WARRIOR_PLAYTEST = "REFRESH-RESUME-ROADMAP.md#戦士の試遊実装"
NUMERIC_ONLY = {"warrior_A01", "hunter_A01", "hunter_A05", "black_mage_A01", "white_mage_A01"}
AFFIX_ADDITIONS = {
    "ELEM_DMG:slash": ("#533", "斬撃部分の倍率・混合・HP支払い"),
    "ELEM_DMG:thunder": ("#533", "雷部分の倍率・上限・副手へ漏れない"),
}


def records(path):
    with (DESIGN / path).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def row(kind, id_, state, *, evidence="", scope="", test=False, fired=False, complete=False, public=False, job=""):
    if (fired and not test) or (public and not complete):
        raise ValueError(f"inconsistent evidence: {kind}/{id_}")
    if test and not evidence:
        raise ValueError(f"test without evidence: {kind}/{id_}")
    return dict(category=kind, id=id_, job=job, state=state, implemented_complete=complete,
                tested=test, fired=fired, published=public, ref=evidence, evidence_scope=scope)


def inventory(master, gear):
    if master["publicEnabled"] is not False:
        raise ValueError("refresh master is no longer public-OFF")
    expanded = json.loads((ROOT / "data/basic_job_skill_refresh.json").read_text(encoding="utf-8"))
    expanded_jobs = set(expanded["grades"]) - {"warrior"}
    expanded_ids = {skill["id"] for skill in expanded["skills"]}
    if expanded_ids != {skill["designId"] for skill in master["skills"] if skill["jobId"] in expanded_jobs}:
        raise ValueError("basic job playtest IDs do not match the design master")
    early = json.loads((ROOT / "data/early_additional_skill_refresh.json").read_text(encoding="utf-8"))
    early_jobs = set(early["grades"])
    early_ids = {skill["id"] for skill in early["skills"]}
    if early_ids != {skill["designId"] for skill in master["skills"] if skill["jobId"] in early_jobs} or early_jobs & expanded_jobs:
        raise ValueError("early additional playtest IDs do not match the design master")
    early_fixture = "game/tests/early-additional-skill-refresh.test.js"
    early_fired = {"V2-paladin-A02", "V2-paladin-A05", "V2-berserker-A03", "V2-samurai-A01", "V2-samurai-A02", "V2-paladin-U01", "V2-berserker-U01", "V2-samurai-U01"}
    support = json.loads((ROOT / "data/support_additional_skill_refresh.json").read_text(encoding="utf-8"))
    support_jobs = set(support["grades"])
    support_ids = {entry["id"] for entry in support["skills"]}
    if support_ids != {s["designId"] for s in master["skills"] if s["jobId"] in support_jobs} or support_jobs & (early_jobs | expanded_jobs | {"warrior"}):
        raise ValueError("support additional playtest IDs do not match the design master")
    support_fixture = "game/tests/support-additional-skill-refresh.test.js"
    rows = []
    for k in master["jobs"]:
        if k == "warrior":
            rows.append(row("job", k, "部分実装", evidence=WARRIOR_PLAYTEST, test=True,
                            scope="新規試遊セーブの通常画面・戦闘に全17技能を接続。武器条件の最終確定と統合調整は残件"))
        elif k in support_jobs:
            rows.append(row("job", k, "部分実装", evidence=support_fixture, test=True,
                            scope="世代4で全技能を接続。通常の習得装備、全能動技の実行、代表効果を確認。全効果の個別発動網羅と統合調整は別"))
        elif k in early_jobs:
            rows.append(row("job", k, "部分実装", evidence=early_fixture, test=True,
                            scope="世代3試遊の全技能を接続。解放・転職・購入装備・代表発動を確認。全効果・統合調整は別"))
        elif k in expanded_jobs:
            rows.append(row("job", k, "実装済み・未検証", evidence="REFRESH-RESUME-ROADMAP.md#基本職8職の試遊実装",
                            scope="試遊用の通常導線に全技能と成長ランクを接続。職単位の統合・数値確認は後工程"))
        else:
            rows.append(row("job", k, "部分実装", evidence="#518", scope="候補成長の実行入口あり。全技能・継承・装備を合わせた職単位合格なし"))
    warrior_skills = json.loads((ROOT / "data/warrior_skill_refresh.json").read_text(encoding="utf-8"))["skills"]
    warrior_ids = {skill["id"] for skill in warrior_skills}
    if warrior_ids != {skill["designId"] for skill in master["skills"] if skill["jobId"] == "warrior"}:
        raise ValueError("warrior playtest IDs do not match the design master")
    for s in master["skills"]:
        id_, kind, job = s["designId"], s["kind"], s["jobId"]
        old = s["legacyEvidence"]["runtimeId"]
        if id_ in warrior_ids:
            rows.append(row(kind, id_, "実戦発動確認済み", job=job, evidence=f"#541 / {WARRIOR_PLAYTEST}",
                            scope="効果発動は#541で個別確認。試遊版の正規経路へ接続し、実行値・APとLvを照合。武器条件は暫定",
                            test=True, fired=True))
        elif id_ in support_ids:
            fired = kind in ("active", "ultimate")
            rows.append(row(kind, id_, "実戦発動確認済み" if fired else "実装済み・テスト済み",
                            job=job, evidence=support_fixture, test=True, fired=fired,
                            scope="通常の習得・全ランク・装着" + ("、有効盤面でのコマンド発動。全効果の個別確認は別" if fired else "。個別パッシブ発動の網羅は別")))
        elif id_ in EXACT_SKILLS:
            ref, scope = EXACT_SKILLS[id_]
            rows.append(row(kind, id_, "実戦発動確認済み", job=job, evidence=ref, scope=scope+"。隔離での個別確認のみ", test=True, fired=True))
        elif id_ in early_ids:
            fired = id_ in early_fired
            rows.append(row(kind, id_, "実戦発動確認済み" if fired else "実装済み・テスト済み", job=job, evidence=early_fixture,
                            scope="通常導線でAP・全ランク・装着を確認" + ("。個別発動も確認" if fired else "。個別効果の発動は未確認"),
                            test=True, fired=fired))
        elif id_ in expanded_ids:
            rows.append(row(kind, id_, "実装済み・未検証", job=job, evidence="data/basic_job_skill_refresh.json",
                            scope="通常の習得・装備・戦闘へ接続。効果の個別照合とバランス検証は後工程"))
        elif old in NUMERIC_ONLY:
            rows.append(row(kind, id_, "部分実装", job=job, evidence="#518", scope="承認した数値の一部を接続。全契約の確認は別"))
        else:
            reason = "旧ID照合のみ。新設計の動作確認なし" if old else "新設計の実行ID未接続"
            rows.append(row(kind, id_, "未実装", job=job, evidence="#515", scope=reason))
    effect_families = {}
    for g in gear["equipment"]:
        evidence = g["individualEvidence"]
        intake = any(g[k]["result"] == "equip-only" for k in ("common", "rarePlus5"))
        fired = (evidence or {}).get("battle") == "direct"
        scope = "実エンジンの装備判定を通過（入手・全効果は未確認）" if intake else "試作装備の判定未通過"
        if evidence:
            scope += "：" + " / ".join(evidence["checks"])
        rows.append(row("equipment", g["id"], "実戦発動確認済み" if fired else "部分実装" if intake or evidence else "未実装",
                        evidence=evidence["ref"] if evidence else "gear-coverage-ledger", scope=scope, test=intake or bool(evidence), fired=fired))
    for a in gear["effects"]:
        evidence = a["individualEvidence"]
        extra = AFFIX_ADDITIONS.get(a["id"])
        fired = (evidence or {}).get("runtime") == "battle" or extra is not None
        scope = " / ".join(evidence["checks"]) if evidence else "旧登録／定義のみ。新設計の効果実行未確認"
        if extra:
            scope = extra[1]
        v = row("affix_effect", a["id"], "実戦発動確認済み" if fired else "部分実装" if evidence else "未実装",
                evidence=extra[0] if extra else evidence["ref"] if evidence else "#507",
                scope=scope+"。新抽選・幅・重複・適用範囲全体は未完", test=bool(evidence or extra), fired=fired)
        rows.append(v)
        effect_families.setdefault(a["family"], []).append(v)
    for a in gear["affixFamilies"]:
        family = effect_families.get(a["id"], [])
        count = sum(r["tested"] for r in family)
        fired = sum(r["fired"] for r in family)
        rows.append(row("affix_family", a["id"], "部分実装" if count else "未実装",
                        evidence="子効果の各行" if count else "#507",
                        scope=f"子効果の試験 {count}/{len(family)}、実戦効果 {fired}。系統全体の検証は別",
                        test=bool(count), fired=bool(fired)))
    sources = (
        ("ordinary-enemy-tactics-20261212/ordinary-tactics.csv", "enemy_id", None, "#526"),
        ("strong-enemy-tactics-20261212/strong-tactics.csv", "enemy_id", "strong", "#524"),
        ("bounty-tactics-20261212/bounty-tactics.csv", "bounty_id", "bounty", "#522"),
        ("boss-tactics-20261212/boss-tactics.csv", "boss_id", "boss", "#520"),
    )
    enemies = set()
    for path, key, type_, ref in sources:
        for e in records(path):
            id_ = e[key]
            if id_ in enemies:
                raise ValueError(f"duplicate enemy: {id_}")
            enemies.add(id_)
            if id_ == "map2_gate_sylvan":
                rows.append(row(type_, id_, "実戦発動確認済み", evidence="#538",
                                scope="行動候補4件の隔離実戦、火傷半減候補・新相性の適用なし。本体未反映", test=True, fired=True))
            else:
                rows.append(row(type_ or e["grade"], id_, "未実装", evidence=ref, scope="新戦術の本体入口なし。編成で出現しても戦術接続とは別"))
    affinity = json.loads((DESIGN / "enemy-affinity-20261212/proposed-affinity.json").read_text())["enemies"]
    if set(affinity) != enemies:
        raise ValueError("mismatched tactic/affinity ID universes")
    for id_ in affinity:
        hit = id_ == "slime"
        rows.append(row("affinity", id_, "実戦発動確認済み" if hit else "実装済み・テスト済み",
                        evidence="#537", scope="隔離データを遭遇生成で照合" + ("、個別の闇弱点で45→67" if hit else "。個別有効性未確認"), test=True, fired=hit))
    for f in records("formation-tactics-20261212/formation-patterns.csv"):
        rows.append(row("formation", f["site"]+"/"+f["section"]+"/"+f["pattern_id"], "実装済み・テスト済み",
                        evidence="#537", scope="隔離の実際の遭遇生成で全区間を走査。本体の新世代への統合と抽選頻度は別", test=True))
    for d in records("formation-tactics-20261212/site-review.csv"):
        rows.append(row("dungeon", d["site"], "部分実装", evidence="#537",
                        scope="隔離で当該地点の配置はテスト済み。自然攻略・入手経路は未完", test=True))
    keys = {(r["category"], r["id"]) for r in rows}
    if len(keys) != len(rows) or collections.Counter(r["category"] for r in rows) != collections.Counter(COUNTS):
        raise ValueError("designed rows changed: update denominators with evidence, rather than guessing")
    return sorted(rows, key=lambda r: (list(COUNTS).index(r["category"]), r["id"]))


def summarize(rows, base):
    sums = {}
    for t, total in COUNTS.items():
        part = [r for r in rows if r["category"] == t]
        d = dict(total=total, states={s: sum(r["state"] == s for r in part) for s in STATES})
        for key in ("implemented_complete", "tested", "fired", "published"):
            d[key] = sum(r[key] for r in part)
        d["remaining"] = total - d["implemented_complete"]
        sums[t] = d
    return {"base": base, "criteria": "新設計全体の統合のみ完了。tested/firedは各行に示した範囲のみ", "counts": sums}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True, help="40-character reference commit used to verify the evidence")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}", args.base):
        parser.error("--base must be an exact SHA")
    master = json.loads(subprocess.check_output(["python3", __file__.replace("refresh-progress-ledger.py", "master.py")], cwd=ROOT))
    gear = json.loads(subprocess.check_output(["node", __file__.replace("refresh-progress-ledger.py", "gear-coverage-ledger.mjs"), args.base], cwd=ROOT))
    if gear["sourceCommit"] != args.base:
        raise ValueError("gear evidence source is not the asserted baseline")
    lines = inventory(master, gear)
    args.out.mkdir(parents=True, exist_ok=True)
    with (args.out/"items.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(lines[0]))
        writer.writeheader()
        writer.writerows(lines)
    (args.out/"summary.json").write_text(json.dumps(summarize(lines, args.base), indent=2, ensure_ascii=False)+"\n", encoding="utf-8")


if __name__ == "__main__":
    main()
