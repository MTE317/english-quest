#!/usr/bin/env python3
"""Rebuild committed audit summaries from prior #1080 ledger and gzip JSONL."""
import collections
import csv
import gzip
import hashlib
import json
from pathlib import Path

base = Path(__file__).resolve().parent
raw = {}
sha = {}
for path in sorted((base / 'raw').glob('*.jsonl.gz')):
    key = path.name.removesuffix('.jsonl.gz')
    content = gzip.decompress(path.read_bytes())
    raw[key] = [json.loads(line) for line in content.splitlines()]
    sha[key] = hashlib.sha256(content).hexdigest()
(base / 'raw/sha256.json').write_text(json.dumps(sha, indent=2) + '\n')
original = {}
with (base.parent / 'player-description-audit/skill-endpoints.csv').open() as file:
    for row in csv.DictReader(file):
        if row['type'] == 'passive':
            original[row['skill_id'], int(row['skill_level'])] = row['observed_any_effect'] == 'True'
new = dict(original)
cases = collections.defaultdict(list)

def record(key, fixture, observed, seed, attempts, trigger, reason=''):
    if observed:
        new[key] = True
    cases[key].append(dict(fixture=fixture, observed=observed, seed=seed, attempts=attempts, trigger=trigger, reason=reason))

for fixture in ['passive-context5', 'passive-context6']:
    for row in raw[fixture]:
        for ep in row['levels']:
            record((row['id'], ep['level']), fixture, ep['result'] == 'effect-observed',
                   ep.get('seed'), len(ep['attempts']), ep.get('triggerAction', ''), ep.get('reason', ''))
for fixture in ['targeted-passives', 'chain-passives', 'status-passives']:
    for row in raw[fixture]:
        record((row['id'], row['lv']), fixture, row.get('observed', False),
               (row.get('example') or {}).get('seed'), row.get('seeds', row.get('n', len(row.get('rows', [])))),
               fixture, row.get('error', ''))
with (base / 'passive-endpoints.csv').open('w', newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['skill_id','level','prior_observed','newly_observed','cumulative_observed','fixtures','attempted_seed_pairs','triggers','last_reasons'])
    for key, prior in sorted(original.items()):
        if key not in cases:
            continue
        rows = cases[key]
        writer.writerow([*key, prior, new[key] and not prior, new[key],
                         ';'.join(r['fixture'] for r in rows), sum(r['attempts'] for r in rows),
                         ';'.join(r['trigger'] + '@' + str(r['seed']) for r in rows if r['observed']),
                         ';'.join(r['reason'] for r in rows if not r['observed'])])

unconfirmed = {(r['id'], r['name']) for r in raw['enemy-conditional'] if r.get('outcome') == 'unresolved'}
found = {}
extensions = ['enemy-extended','enemy-extended-lowhp','enemy-extended-silence','enemy-extended-curse']
for fixture in extensions:
    for row in raw[fixture]:
        if row['type'] != 'formation':
            continue
        for id, names in row['actions'].items():
            for name, count in names.items():
                key = id, name
                if key in unconfirmed and key not in found:
                    found[key] = fixture, row['site'], row['floor'], row['seed'], count
with (base / 'enemy-followup.csv').open('w', newline='') as f:
    writer = csv.writer(f)
    writer.writerow(['enemy_id','action_name','observed','fixture','site','floor','seed','announced_count'])
    for key in sorted(unconfirmed):
        writer.writerow([*key, key in found, *found.get(key, ('','','','',''))])

def passive_summary(table):
    ids = collections.defaultdict(list)
    for (id, rank), x in table.items():
        ids[id].append(x)
    return dict(attemptedIds=len(ids), observedAny=sum(any(x) for x in ids.values()),
                observedAllEndpoints=sum(all(x) for x in ids.values()),
                observedEndpoints=sum(table.values()), possibleEndpoints=len(table))

enemy_summary = {}
for key in ['enemy-smoke', *extensions]:
    rows = [r for r in raw[key] if r['type'] == 'formation']
    enemy_summary[key] = dict(formations=len(rows), questions=sum(r['questions'] for r in rows),
        actions=sum(count for r in rows for acts in r['actions'].values() for count in acts.values()),
        blocked=sum(r['blocked'] for r in rows), errors=sum(len(r['errors']) for r in rows), summary=raw[key][-1])
summary = {
 'baseline':'a8309361e37299a4c74291ee0f1c88b30c677f30',
 'priorPassive':passive_summary(original), 'combinedPassive':passive_summary(new),
 'currentGenericSeedAttempts': {c:sum(len(ep['attempts']) for r in raw[c] for ep in r['levels'])
                                for c in ['passive-context5','passive-context6']},
 'additionalPassiveFixtures': {c: {r['id']+'@'+str(r['lv']):{k:v for k,v in r.items() if k not in ('rows','id','lv')}
                                   for r in raw[c]} for c in ['targeted-passives','chain-passives','status-passives']},
 'enemy':enemy_summary, 'enemyConditional':raw['enemy-conditional'][-1],
 'enemyNewlyObserved':len(found), 'enemyRemaining':len(unconfirmed)-len(found),
 'extremeStones':[{k:v for k,v in r.items() if k!='rows'} for r in raw['extreme-stones']],
 'resourceBoundary': raw['resource-boundary'],
}
(base / 'summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
