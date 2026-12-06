"""Summarize the Node harness artifacts without committing large run traces."""
import collections
import csv
import json
import pathlib
import sys

src = pathlib.Path(sys.argv[1])
dest = pathlib.Path(sys.argv[2])
dest.mkdir(parents=True, exist_ok=True)


def read(name):
    return json.loads((src / f"{name}.json").read_text())


def table(name, header, rows):
    with (dest / f"{name}.csv").open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


totals, misses, settlements, skills, stones = [], [], [], [], []
for version in ('pre', 'drop', 'base', 'journal', 'martial', 'arcane', 'targeted', 'targeted-fresh', 'salvage'):
    if not (src / f'{version}.json').exists():
        continue
    dataset = read(version)
    meta = {n['key']: n for n in dataset['aggregate']}
    for run, stats in zip(dataset['legal'], dataset['legalTotals'], strict=True):
        tag = version, run['season'], run['accuracy'], run['seed']
        battles = [b for a in run['runs'] for b in a['battles']]
        first_upgrade = next((t['target'] for t in run['town']
                              if any(g['slot'] == 'weapon' for g in t['equipped'])), '')
        faced = [a for a in run['runs'] if a['battles']]
        shop = [t['gold'] for t in run['town']]
        materials = run['final']['materials']
        spent = stats['expenses']
        final = run['final']['gold']
        totals.append((*tag, len(run['reached']), len(run['clear']),
                       sum(n not in run['clear'] for n in meta if not meta[n]['optional']),
                       sum(a['status'] == 'defeated' for a in faced),
                       sum(b['bounty'] for b in battles), sum(b['questions'] for b in battles),
                       first_upgrade, min(shop, default=final), final,
                       spent.get('workshop', 0)+spent.get('alchemyFacility', 0),
                       sum(spent.get(k, 0) for k in ('inn', 'items', 'revive', 'cure')),
                       stats['crafts'], stats['spendCounts'].get('enhance', 0),
                       stats['refusals'].get('enhance:stones', 0), stats['refusals'].get('enhance:budget', 0),
                       stats['refusals'].get('brew:materials', 0), stats['refusals'].get('enchant:powder', 0),
                       len(stats.get('study', ())), materials.get('enchant_powder', 0)))
        by_stone = collections.Counter()
        for t in run['town']:
            by_stone.update((t.get('build') or {}).get('stoneRefusals', {}))
        stones.extend((*tag, k, v) for k, v in sorted(by_stone.items()))
        for node in meta:
            relevant = [a for a in run['runs'] if a['target'] == node]
            if node not in run['clear']:
                misses.append((*tag, node, meta[node]['region'], meta[node]['optional'], node in run['reached'],
                               '|'.join(f"{a['status']}:{a['reason'] or ''}" for a in relevant)))
        for a in faced:
            if a['status'] != 'defeated':
                continue
            last = a['battles'][-1]
            settlements.append((*tag, a['target'], last['key'], last['boss'], last['bounty'],
                                a['before']['gold'], a['after']['gold'], '/'.join(last['ids'])))

usage = []
for campaign in ('early', 'late'):
    for variant in ('control', 'thief', 'warrior', 'hunter', 'black', 'white'):
        name = f'effect-{campaign}-{variant}'
        if not (src / f'{name}.json').exists():
            continue
        d = read(name)
        groups = collections.defaultdict(list)
        for r in d['standard']:
            groups[r['node']].append(r)
        for node, rows in sorted(groups.items()):
            fought = [r for r in rows if r['battles']]
            if variant == 'control':
                by_skill = collections.defaultdict(collections.Counter)
                for r in fought:
                    for b in r['battles']:
                        for action, counts in b['actions'].items():
                            by_skill[action].update(counts)
                for action, counts in sorted(by_skill.items()):
                    usage.append((campaign, node, action, counts['uses'], counts['correct'], counts['damage']))
            skills.append((campaign, variant, node, len(rows), len(fought),
                           sum(r['status'] == 'clear' for r in fought),
                           sum(b['questions'] for r in fought for b in r['battles'])))
table('progression', ('scenario','season','accuracy','seed','reached','cleared','missingNonOptional','defeats',
      'bountyBattles','questions','firstStockWeaponCheckpoint','minTownGold','finalGold','facilitySpend',
      'resupplySpend','crafts','enhanceAttempts','enhanceStoneRefusals','enhanceBudgetRefusals',
      'brewMaterialRefusals','enchantPowderRefusals','studyDraws','powderLeft'), totals)
table('uncleared', ('scenario','season','accuracy','seed','node','region','optional','reached','attemptResults'), misses)
table('stone-refusals', ('scenario','season','accuracy','seed','stone','refusals'), stones)
table('defeats', ('scenario','season','accuracy','seed','target','actualNode','boss','bounty','goldBefore','goldAfter','enemies'), settlements)
table('skill-check', ('panel','variant','node','samples','fought','cleared','questionsAllFought'), skills)
table('skill-usage', ('panel','node','action','uses','correct','directEnemyHpLossDuringAction'), usage)

pairs = []
for stage in ('early', 'late'):
    c_name = f'effect-{stage}-control'
    if not (src / f'{c_name}.json').exists():
        continue
    keys = ('node', 'season', 'accuracy', 'seed')
    fit = {tuple(r[k] for k in keys): r for r in read(c_name)['standard']}
    for variant in ('thief', 'warrior', 'hunter', 'black', 'white'):
        name = f'effect-{stage}-{variant}'
        if not (src / f'{name}.json').exists():
            continue
        for v in read(name)['standard']:
            key = tuple(v[k] for k in keys)
            c = fit[key]
            questions = lambda r: sum(b['questions'] for b in r['battles'])
            if c['battles'] and v['battles']:
                pairs.append((stage, variant, *key, c['status'], v['status'], questions(c), questions(v)))
table('skill-paired', ('panel', 'variant', 'node', 'season', 'accuracy', 'seed', 'controlResult',
      'withoutResult', 'controlQuestions', 'withoutQuestions'), pairs)

versions = ('mastery-before', 'mastery-current')
mastery = []
if all((src / f'{name}.json').exists() for name in versions):
    per_build = [read(name)['standard'] for name in versions]
    for a, b in zip(*per_build, strict=True):
        key = ('node','season','accuracy','seed')
        assert tuple(a[k] for k in key) == tuple(b[k] for k in key)
        mastery.append((*(a[k] for k in key), a['status'], b['status'],
                        *(sum(fight['questions'] for fight in r['battles']) for r in (a,b))))
table('mastery-paired', ('node','season','accuracy','seed','beforeStatus','currentStatus',
      'beforeQuestions','currentQuestions'), mastery)
