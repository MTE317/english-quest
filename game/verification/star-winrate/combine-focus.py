"""Combine same-scenario seed shards by counts, never average percentages."""
import collections
import csv
import json
import math
import sys
from pathlib import Path

source, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)
rows = collections.defaultdict(list)
complete = set()
fields = ('rounds', 'questions', 'hp', 'mp', 'ko', 'medicine', 'bossReached', 'midbossReached', 'bossEntryHp', 'bossEntryMp', 'midbossEntryHp', 'midbossEntryMp', 'timeouts', 'blocked')
for path in sorted(source.glob('focus-star1-*.json')):
    doc = json.loads(path.read_text(encoding='utf-8'))
    arm = (doc['scale'], doc['spdFactor'])
    terrain = 'route' if 'route-review' in path.name else 'single'
    check = (terrain, *arm, doc['salt'])
    if check in complete:
        raise ValueError('duplicate shard: ' + str(check))
    complete.add(check)
    for site in doc['sites']:
        rows[(terrain, *arm, site['site'], site['stage'], site['role'], 'all')].append(site)
        for subset, metrics in site.get('strongBreakdown', {}).items():
            rows[(terrain, *arm, site['site'], site['stage'], site['role'], subset)].append(metrics)

arms = [(1,1),(1.7,1),(1.7,1.25)]
expected = {(terrain, *arm, s) for terrain, seeds in [
    ('single', [18101,18113,18127,18133,18143,18149,18169,18181]),
    ('route',[0,2718])] for arm in arms for s in seeds}
def wilson(w,n):
    if not n:
        return (None,None)
    z=1.95996398454
    p=w/n
    q=(p+z*z/(2*n))/(1+z*z/n)
    d=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n)
    return (max(0,q-d)*100,min(1,q+d)*100)
def mean(samples, key):
    if key in ('bossReached','midbossReached','timeouts','blocked'):
        return sum(s.get(key) or 0 for s in samples)
    arrivals = {'bossEntryHp':'bossReached','bossEntryMp':'bossReached','midbossEntryHp':'midbossReached','midbossEntryMp':'midbossReached'}
    weight = arrivals.get(key, 'n')
    terms = [(s[key],s.get(weight,0)) for s in samples if s.get(key) is not None and s.get(weight,0)]
    return sum(v*w for v,w in terms)/sum(w for _,w in terms) if terms else None
def aggregated(samples):
    n=sum(d.get('n',0) for d in samples)
    wins=sum(d.get('wins') or 0 for d in samples)
    target=next((s['target'] for s in samples if s.get('target') is not None),None)
    pct=wins/n*100 if n else None
    return [n,wins if n else None,pct,target,pct-target if pct is not None and target is not None else None,*wilson(wins,n),*(mean(samples,key) for key in fields)]

def export(name,indexed,headers):
    with (out/name).open('w',newline='',encoding='utf-8') as f:
        writer=csv.writer(f,delimiter='\t')
        writer.writerow([*headers,'n','wins','win_pct','target','delta_pp','wilson_lo','wilson_hi',*fields])
        for key,samples in sorted(indexed.items()):
            writer.writerow([*key,*aggregated(samples)])

export('sites.tsv',rows,('scope','atk','spd','site','stage','role','subset'))
grouped=collections.defaultdict(list)
for (terrain,atk,spd,site,stage,role,subset),samples in rows.items():
    grouped[(terrain,atk,spd,stage,role,subset)].extend(samples)
export('summary.tsv',grouped,('scope','atk','spd','stage','role','subset'))
missing=sorted(expected-complete)
lines=['# ★1 実費補給の確認','',f'シード別の結果ファイル: {len(expected&complete)}/{len(expected)}。']
if missing: lines+=['','欠測: '+str(missing)]
lines+=['','| STR/MAG | SPD | 段階 | 役割 | 勝利 | 勝率 | 平均出題 | 平均戦闘不能 |','|---:|---:|---:|---|---:|---:|---:|---:|']
for (terrain,atk,spd,stage,role,subset),samples in sorted(grouped.items()):
    if terrain!='single' or subset!='all':
        continue
    n,w,p,*_=aggregated(samples)
    if n: lines.append(f'| {atk} | {spd} | S{stage} | {role} | {w}/{n} | {p:.1f}% | {mean(samples,"questions"):.1f} | {mean(samples,"ko"):.2f} |')
lines+=['','地点別表・95% Wilson区間・連戦は成果物を参照。1地点・1役割につき200試行が目標。希少な編成の実数は少ない場合がある。']
(out/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
if missing: sys.exit('one or more verification shards are missing')
