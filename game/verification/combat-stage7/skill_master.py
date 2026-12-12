"""Join Stage 7 candidate skills without turning design prose or aliases into live effects."""
from collections import Counter
from pathlib import Path
import csv
import json

ROOT = Path(__file__).resolve().parents[3]
DISPLAY_ROWS = {"アクティブ": 461, "パッシブ": 338, "奥義": 50, "共通": 1}
KEYS = {"アクティブ": "active", "パッシブ": "passive", "奥義": "ultimate", "共通": "common"}
RETIRED_DESIGN = {'V2-common-P01': 'common_mana_afterglow'}
SAFE_MAPPING = {"same_id_name", "unique_same_job_name"}

def require(ok, what):
    if not ok:
        raise ValueError(what)

def table(root, filename, key):
    with (root / 'docs/design' / filename).open(encoding='utf-8-sig', newline='') as source:
        rows = list(csv.DictReader(source))
    by_id = {row[key]: row for row in rows}
    require(len(by_id) == len(rows) and all(by_id), f'duplicate or missing ID: {filename}')
    return by_id

def switch(row, *fields):
    return {dest: row[src] for dest, src in fields}

def portable_number(value):
    if not value or value == '—':
        return None
    try:
        return int(value)
    except ValueError:
        try:
            return float(value)
        except ValueError:
            return value

def build_skill_master(repo_root=ROOT):
    root = Path(repo_root)
    base = table(root, 'skill-design-v2-20261212.csv', '設計ID')
    active = table(root, 'active-v3-performance-20261212/active-v3-proposal.csv', 'design_id')
    passage = 'job-growth-capacity-ultimate-20261212/'
    passive = table(root, passage + 'passive-v3-proposal.csv', 'design_id')
    ultimate = table(root, passage + 'ultimate-v3.csv', 'design_id')
    ap = table(root, 'ap-progression/skill-ap-ledger.csv', 'design_id')
    map509 = table(root, 'combat-integration/skill-design-ledger.csv', 'design_id')
    runtime509 = table(root, 'combat-integration/skill-runtime-ledger.csv', 'runtime_id')
    require(Counter(r['スキル種別'] for r in base.values()) == DISPLAY_ROWS, 'v2 split')
    require(ap.keys() == base.keys() == map509.keys(), 'AP / runtime mappings must cover all design IDs')
    # Keep the date-stamped PR evidence intact; only active/composable inputs are removed.
    for key, retired_runtime in RETIRED_DESIGN.items():
        require(base[key]['スキル種別'] == '共通' and ap[key]['current_id'] == retired_runtime
            and map509[key]['mapped_current_id'] == retired_runtime, 'retired identity drift '+key)
        for source in (base, ap, map509):
            del source[key]
        del runtime509[retired_runtime]
    for cat, rows in (('アクティブ', active), ('パッシブ', passive), ('奥義', ultimate)):
        require(set(rows) == {k for k,r in base.items() if r['スキル種別'] == cat}, 'v3 inventory: '+cat)
    skills = []
    unresolved = []
    runtime_links = set()
    for key, initial in base.items():
        price, candidate = ap[key], map509[key]
        kind = initial['スキル種別']
        maximum = int(initial['最大Lv案'])
        capacity = portable_number(initial['容量候補'])
        effect = switch(initial, ('category','効果分類'), ('target','対象'), ('reference','参照能力・基礎'),
                        ('attribute','属性／合成'), ('equipment','装備条件'), ('unit','倍率単位'),
                        ('chance','基礎付与率（Lv1→最大）'), ('duration','持続'), ('trigger','発動条件'),
                        ('tradeoff','代償'), ('inheritance','継承条件'))
        mp = portable_number(initial['基礎MP'])
        multipliers = [portable_number(initial[f'Lv{i}倍率']) for i in range(1, maximum+1)]
        descriptions = [initial[f'Lv{i}追加・支援効果'] for i in range(1, maximum+1)]
        origin = {'common':508, 'active':513, 'passive':511, 'ultimate':511}[KEYS[kind]]
        review = initial['重点確認事項']
        status = initial['設計状態']
        if kind == 'アクティブ':
            a = active[key]
            require(a['name'] == initial['スキル名'] and a['job'] == initial['ジョブ'], 'active identity '+key)
            require(int(a['max_lv']) == maximum, 'active max level '+key)
            capacity = int(a['v3_cost_candidate'])
            effect.update(switch(a, ('category','effect_category'), ('target','target'),
                ('reference','reference_candidate'), ('attribute','attribute'), ('equipment','equipment_condition'),
                ('unit','multiplier_unit'), ('chance','base_rate_candidate'), ('duration','duration_candidate'),
                ('trigger','trigger_candidate'), ('tradeoff','tradeoff'), ('inheritance','inheritance')))
            mp = portable_number(a['base_mp_candidate'])
            multipliers = [portable_number(a[f'v3_multiplier_lv{i}']) for i in range(1, maximum+1)]
            descriptions = [a[f'v3_effect_lv{i}'] for i in range(1, maximum+1)]
            review, status = a['integration_review'], a['status']
        elif kind == 'パッシブ':
            p = passive[key]
            require(p['name'] == initial['スキル名'] and p['job'] == initial['ジョブ'], 'passive identity '+key)
            require(int(p['max_lv']) == maximum, 'passive max level '+key)
            capacity = int(p['v3_cost_candidate'])
            effect.update(switch(p, ('equipment','equipment_condition'), ('trigger','trigger_condition_candidate'),
                                 ('tradeoff','tradeoff_candidate'), ('inheritance','inheritance_condition')))
            descriptions = [p[f'v3_lv{i}'] for i in range(1, maximum+1)]
            review, status = p['integration_constraint'], p['status']
        elif kind == '奥義':
            u = ultimate[key]
            require(u['skill_name'] == initial['スキル名'] and u['job_id'] == price['job_id'], 'ultimate identity '+key)
            maximum, mp, capacity = int(u['max_lv_candidate']), int(u['mp']), None
            # #511 expresses entire composite effects in prose. Incompatible V2 classifier
            # fields are separate evidence, not another candidate value to apply.
            effect = {'target':u['target'], 'ex':int(u['ex']), 'levelTextBasis':'ultimate_v3_full_proposal',
                      'v2ReferenceOnly':effect}
            multipliers, descriptions = [None], [u['effect_proposal']]
            review, status = u['review'], '第3稿・検証候補'
            require(maximum == 1 and mp == 0 and effect['ex'] == 100, 'ultimate common rules '+key)

        require(price['name'] == initial['スキル名'] and price['kind'] == kind, 'AP identity '+key)
        require(int(price['max_lv']) == maximum, 'AP level mismatch '+key)
        require(candidate['mapping'] == price['mapping'] and candidate['mapped_current_id'] == price['current_id'],
                'AP and combat mapping disagreement '+key)
        levels = [{'level':i, 'multiplier':multipliers[i-1], 'effectText':descriptions[i-1],
                   'ap':int(price['learn_B'] if i == 1 else price[f'up{i}_B'])}
                  for i in range(1, maximum+1)]
        require(sum(level['ap'] for level in levels) == int(price['total_B']), 'AP B amount '+key)
        require((kind == '奥義' and capacity is None) or (isinstance(capacity, int) and 1 <= capacity <= 6),
                'invalid candidate capacity '+key)
        proposed = json.loads(price['prereq_proposed'] or '[]')
        for edge in proposed:
            dst = edge['id']
            require(dst in base and dst != key, 'unknown/circular prerequisite '+key)
            require(ap[dst]['job_id'] == price['job_id'] and base[dst]['スキル種別'] not in ('奥義','共通'),
                    'prerequisite must be same-job non-ultimate '+key)
            require(1 <= edge['level'] <= int(ap[dst]['max_lv']), 'invalid prerequisite rank '+key)

        runtime_id = candidate['mapped_current_id'] or None
        old = None
        if runtime_id:
            require(candidate['mapping'] in SAFE_MAPPING, 'unsafe candidate runtime ID '+key)
            require(runtime_id not in runtime_links and runtime_id in runtime509, 'unknown or duplicate live ID '+key)
            runtime_links.add(runtime_id)
            old = runtime509[runtime_id]
            old = {'kind':old['kind'], 'path':old['path'], 'levels':json.loads(old['current_effective_level1_then_deltas_against_level1']),
                   'prerequisites':json.loads(old['current_prereq'] or '[]')}

        reasons = ['candidate-v3-effect-not-compiled']
        if runtime_id is None:
            reasons.append('runtime-id-unresolved')
        if kind == '奥義':
            reasons.append('ultimate-inheritance-and-equipment-rules-unresolved')
        unresolved.append({'designId':key, 'reasons':reasons, 'review':review,
                           'ordinalCandidateNotAlias':candidate['ordinal_candidate'] or None})
        skills.append({
            'designId':key, 'jobId':price['job_id'], 'name':initial['スキル名'], 'kind':KEYS[kind],
            'levelMax':maximum, 'capacity':capacity, 'baseMp':mp, 'levels':levels, 'effectCandidate':effect,
            'ap':{'band':'B', 'role':price['band'], 'core':price['core']=='1', 'learn':levels[0]['ap'],
                  'total':int(price['total_B']), 'prerequisites':proposed,
                  'countsForUltimate':price['ultimate_eligible']=='1', 'countsForMastery':price['master_eligible']=='1'},
            'legacyEvidence':{'sourcePR':509, 'mapping':candidate['mapping'], 'runtimeId':runtime_id, 'effect':old,
                              'safeForMigration':False},
            'activation':{'ready':False, 'reasons':reasons}, 'source':{'base':508,'effect':origin,'ap':512},
            'review':review, 'status':status
        })

    # Validate acyclicity of the complete candidate purchase graph.
    edges = {s['designId']: [e['id'] for e in s['ap']['prerequisites']] for s in skills}
    complete = set()
    def validate_course(node, visiting):
        require(node not in visiting, 'cycle in AP prerequisites: '+node)
        if node not in complete:
            for dep in edges[node]:
                validate_course(dep, visiting | {node})
            complete.add(node)
    for node in edges:
        validate_course(node, set())
    return {'skills':skills, 'skillUnresolved':unresolved, 'retiredSkillIds':sorted(RETIRED_DESIGN),
            'skillCounts':{'byKind':dict(Counter(s['kind'] for s in skills)),
                           'bySkillSourcePR':dict(Counter(str(s['source']['effect']) for s in skills)),
                           'provisionalRuntimeId':len(runtime_links),
                           'unresolvedRuntimeId':len(base)-len(runtime_links),
                           'unlinkedRuntimeIds':sorted(runtime509.keys()-runtime_links),
                           'proposedPrerequisites':sum(bool(e) for e in edges.values()),
                           'totalApB':sum(s['ap']['total'] for s in skills),
                           'ready':0}}

if __name__ == '__main__':
    print(json.dumps(build_skill_master(), ensure_ascii=False, separators=(',', ':')))
