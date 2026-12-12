#!/usr/bin/env python3
"""Generate a review-only AP ledger from #508 design and #509 crosswalk."""
import argparse
import csv
import io
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DOC = ROOT / 'docs/design'
OUTPUT = DOC / 'ap-progression'
CASES = 'ABC'
LEARN = {
    '入門': (5, 10, 15), '標準': (10, 15, 20), '専門': (15, 25, 30),
    '特殊': (25, 35, 45), '奥義': (40, 60, 80),
}
UPGRADE = ((5, 10, 15, 20), (10, 15, 25, 35), (12, 20, 30, 45))

# Two reviewed active foundations per job. P01 is a separate passive candidate;
# ordinal is not used for pricing any skill outside these role-specific selections.
FOUNDATIONS = {
    'warrior': ('0103', '武器技と防御崩し'),
    'knight': ('0103', '護衛と盾攻撃'),
    'monk': ('0103', '武器技と気功の使い分け'),
    'thief': ('0203', 'MP維持と暗闇支援'),
    'hunter': ('0102', '射撃と見極め'),
    'black_mage': ('0103', '炎・雷の攻撃選択'),
    'white_mage': ('0102', '単体・全体回復'),
    'bard': ('0102', '守りと力の歌'),
    'paladin': ('0102', '光撃と障壁'),
    'dark_knight': ('0102', 'HP代償と自己回復'),
    'berserker': ('0102', '単体と範囲の斧技'),
    'samurai': ('0103', '構えと居合'),
    'gladiator': ('0102', '指名と対決'),
    'warrior_monk': ('0102', '攻撃と回復の交互運用'),
    'ascetic': ('0102', '自己回復と気功の交互運用'),
    'executioner': ('0102', '出血と処刑'),
    'ninja': ('0102', '分身の準備と利用'),
    'assassin': ('0203', '毒と異常利用'),
    'bounty_hunter': ('0102', '指定敵への追撃'),
    'dragoon': ('0102', '即発槍撃と跳躍'),
    'gunner': ('0102', '通常射撃と火薬弾'),
    'pirate': ('0102', '初巡の攻撃と号令'),
    'spellblade': ('0104', '属性付与と紋刃'),
    'elementalist': ('0102', '風・土の場の選択'),
    'witch': ('0102', '攻撃と使い魔'),
    'hexer': ('0102', '呪印と攻撃'),
    'necromancer': ('0102', '魂の獲得と消費'),
    'onmyoji': ('0102', '陰陽の交互運用'),
    'shrine_maiden': ('0102', '予防と治療'),
    'summoner': ('0102', '即発と召喚'),
    'druid': ('0102', '継続回復と攻撃'),
    'astrologer': ('0103', '予兆と即時攻撃'),
    'beastmaster': ('0103', '相棒の呼び出しと指示'),
    'puppeteer': ('0102', '人形の展開と攻撃'),
    'dancer': ('0102', '範囲攻撃と鼓舞'),
    'strategist': ('0102', '攻勢・守勢の号令'),
    'jester': ('0103', '囮の設置と移動'),
    'gambler': ('0102', '確実な射撃と賭け'),
    'apothecary': ('0102', '即時回復と解毒'),
    'alchemist': ('0103', '反応の準備と消費'),
    'machinist': ('0102', '機械の設置と攻撃指示'),
    'merchant': ('0203', 'MP譲渡と消費抑制'),
    'cook': ('0102', '仕込みと回復'),
    'archaeologist': ('0103', '鑑定と遺物攻撃'),
    'hero': ('0102', '攻撃と護衛'),
    'demon_lord': ('0102', '魔法と武器の使い分け'),
    'sword_saint': ('0102', '剣撃と受け流し'),
    'sage': ('0102', '複合属性と無属性'),
    'saint': ('0102', '即時回復と防護'),
    'overlord': ('0102', '武器技と攻勢支援'),
}

# Only explicit owner resources; target status, timing, gear, EX, and vague
# design conditions are action legality, not AP purchase prerequisites.
DEPENDENCIES = {
    'ninja': ('分身あり', 'A01'),
    'beastmaster': ('相棒あり', 'A01'),
    'puppeteer': ('人形あり', 'A01'),
    'jester': ('囮あり', 'A01'),
    'machinist': ('機械あり', 'A01'),
}


def records(path):
    with path.open(encoding='utf-8-sig', newline='') as source:
        return list(csv.DictReader(source))


def render(rows):
    out = io.StringIO(newline='')
    writer = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def choose_band(skill, core, common):
    kind, family = skill['スキル種別'], skill['効果分類']
    target, effect = skill['対象'], skill['Lv1追加・支援効果']
    if kind == '奥義':
        return '奥義', '任意の到達点。通常技能の買い揃えとは別枠'
    if common:
        return '標準', '現行の経路未確定。旧共通パッシブ整理案の比較用のみ'
    if core:
        return '入門', '同職だけで基本戦術を組めるよう早期習得を優先'
    if family == '蘇生' or ('味方全体' in target and any(s in effect for s in ('蘇生', '付与済み状態異常を治療', 'MP生成'))):
        return '特殊', '編成をまたぐ復帰・全体資源操作の価値。対象・発動条件を要レビュー'
    if kind == 'パッシブ':
        if any(s in effect for s in ('味方全体', '遠征共有')) or '味方全体' in target:
            return '専門', '範囲・編成への影響を評価。職格と容量による機械的加算なし'
        return '標準', '継承による構成変更を試しやすい通常の選択肢'
    if family in {'特殊機構', 'バリア', '状態異常', 'デバフ'} or '全体' in target:
        return '専門', '専門的な対策・準備・範囲効果の選択肢。用途と取得時期を確認'
    return '標準', '基本戦術に足す属性・対象・支援の選択肢'


def generate():
    source = records(DOC / 'skill-design-v2-20261212.csv')
    crosswalks = records(DOC / 'combat-integration/skill-design-ledger.csv')
    crosswalk = {row['design_id']: row for row in crosswalks}
    ids = {row['設計ID'] for row in source}
    assert len(source) == len(ids) == len(crosswalks) == len(crosswalk) == 850
    assert ids == crosswalk.keys()
    ledger = []
    for skill in source:
        id_ = skill['設計ID']
        job, code = id_.removeprefix('V2-').rsplit('-', 1)
        kind = skill['スキル種別']
        match = crosswalk[id_]
        common = kind == '共通'
        ordinary = kind in ('アクティブ', 'パッシブ')
        pair, role = FOUNDATIONS[job] if not common else ('', '旧共通・MP効率')
        core = ordinary and code in ('A' + pair[:2], 'A' + pair[2:], 'P01')
        band, rationale = choose_band(skill, core, common)
        max_lv = int(skill['最大Lv案'])
        assert max_lv in {1, 3, 5} and (kind != '奥義' or max_lv == 1)
        prereq = ''
        if ordinary and job in DEPENDENCIES:
            trigger, required = DEPENDENCIES[job]
            if trigger == skill['発動条件'] and code != required:
                need_id = f'V2-{job}-{required}'
                assert need_id in ids
                prereq = json.dumps([{'id': need_id, 'level': 1}], separators=(',', ':'))
        check = skill['重点確認事項']
        if not match['mapped_current_id']:
            check += '／既存ID・セーブ移行の対応未確定'
        if common:
            check += '／新容量・旧共通ツリー整理まで総育成費用に算入しない'
        if prereq:
            check += '／同じ専用資源を別技能が生成可能なら習得前提を外す'
        elif core:
            check += '／基本構成が容量内で完結するか確認'
        learn = dict(zip(CASES, LEARN[band]))
        upgrade = {(c, lv): (schedule[lv - 2] if lv <= max_lv else None)
                   for c, schedule in zip(CASES, UPGRADE) for lv in range(2, 6)}
        ledger.append({
            'design_id': id_, 'current_id': match['mapped_current_id'],
            'mapping': match['mapping'], 'job_id': job, 'job': skill['ジョブ'],
            'name': skill['スキル名'], 'kind': kind, 'role': role if core else skill['効果分類'],
            'band': band, 'core': int(core), 'max_lv': max_lv,
            **{f'learn_{c}': learn[c] for c in CASES},
            **{f'up{lv}_{c}': num for (c, lv), num in upgrade.items()},
            **{f'total_{c}': learn[c] + sum(upgrade[c, lv] or 0 for lv in range(2, 6)) for c in CASES},
            'current_prereq': match['current_prereq'], 'prereq_proposed': prereq,
            'ultimate_eligible': int(ordinary), 'master_eligible': int(ordinary),
            'inheritance': skill['継承条件'], 'capacity': skill['容量候補'],
            'rationale': rationale, 'review': check,
        })
    by_job = defaultdict(list)
    for row in ledger:
        if row['kind'] != '共通':
            by_job[row['job_id']].append(row)
    assert set(by_job) == FOUNDATIONS.keys()
    totals = []
    for job, group in by_job.items():
        core = [x for x in group if x['core']]
        ordinary = [x for x in group if x['master_eligible']]
        assert len(core) == 3 and sum(x['kind'] == '奥義' for x in group) == 1
        assert sum(int(x['capacity']) for x in core if x['kind'] == 'アクティブ') <= 15
        assert sum(int(x['capacity']) for x in core if x['kind'] == 'パッシブ') <= 15
        total = {'job_id': job, 'job': group[0]['job'], 'skills': len(group),
                 'active': sum(x['kind'] == 'アクティブ' for x in group),
                 'passive': sum(x['kind'] == 'パッシブ' for x in group),
                 'core_ids': '|'.join(x['design_id'] for x in core)}
        for c in CASES:
            total.update({
                f'core_learn_{c}': sum(x[f'learn_{c}'] for x in core),
                f'core_max_{c}': sum(x[f'total_{c}'] for x in core),
                f'ordinary_learn_{c}': sum(x[f'learn_{c}'] for x in ordinary),
                f'ordinary_max_{c}': sum(x[f'total_{c}'] for x in ordinary),
                f'all_learn_{c}': sum(x[f'learn_{c}'] for x in group),
                f'all_max_{c}': sum(x[f'total_{c}'] for x in group),
            })
        totals.append(total)
    return {'skill-ap-ledger.csv': render(ledger), 'job-totals.csv': render(totals)}


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--check', action='store_true', help='check output is byte-identical; do not write')
    args = cli.parse_args()
    for name, content in generate().items():
        path = OUTPUT / name
        if args.check:
            if not path.is_file() or path.read_bytes() != content.encode():
                raise SystemExit(f'{path} is missing or differs from regenerated output')
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content.encode())
        print(f'{path.relative_to(ROOT)}: {len(list(csv.DictReader(io.StringIO(content))))} rows')


if __name__ == '__main__':
    main()
