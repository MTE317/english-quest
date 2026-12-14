"""Combine native floor reward sampling, bounded replays and observed natural routes.

Do not turn an unvisited site into a zero, add unlike XP cohorts, attribute the
same multi-site trip settlement to each site, or divide unbanked loot by questions
as though it was actually retained.
"""
import csv
import gzip
import json
import math
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median
import sys

probe, replays, raw = (Path(x) for x in sys.argv[1:4])
model = json.loads(probe.read_text())
data, prices = model['sites'], model['itemPrices']
current = defaultdict(list)
for file in sorted(replays.glob('replay-[1-7].jsonl')):
    for line in file.read_text().splitlines():
        row = json.loads(line)
        assert row['accuracy'] == 80 and not row['diary']
        current[row['siteId']].append(row)
natural = defaultdict(list)
win_facts = defaultdict(list)
departures = defaultdict(list)
costs = defaultdict(list)
sample = 0
for file in sorted(raw.glob('eq12-A-*/*.json.gz')):
    with gzip.open(file,'rt') as f: doc=json.load(f)
    for group in doc['results'].values():
        for run in group['runs']:
            sample += 1
            fights = run['naturalAcceptance']['fights']
            by_trip=defaultdict(list)
            for f in fights:
                natural[f['site']].append(f)
                by_trip[f['trip']].append(f)
            events = run['economyStep4']['events']
            for event in events:
                if event['kind']=='battleRewards': win_facts[event['site']].append(event['loot'])
                if event['kind'] in ('buyItems','step7Brew'): costs[event['site']].append(-event['gold'])
            for route in run['route']:
                fs=by_trip[route['trip']]
                if not fs: continue
                # Deliberately attribute to entry only, not every site crossed.
                departures[route['depart']].append((route.get('result'),len(fs),sum(x['questions'] for x in fs)))
assert sample == 18
def p90(v): return sorted(v)[math.ceil(.9*len(v))-1] if v else None
def stat(prefix, values):
    v=list(values)
    return {prefix+'_n':len(v),prefix+'_mean':round(mean(v),3) if v else None,
            prefix+'_p50':median(v) if v else None,prefix+'_p90':p90(v)}
def frac(a,b): return round(a/b,4) if b else None
rows=[]
for d in data:
    site=d['site']; control=current[site]; natural_rows=natural[site]; reward=win_facts[site]
    battles=[r for r in control if r['mode']=='battle']
    route=[r for r in control if r['mode']=='expedition']
    clears=[r for r in route if r['outcome']=='clear']
    worst_control=Counter(r['enemyClass'] for r in battles if r['outcome']!='win')
    start=departures[site]
    parts=d['whole']
    row=dict(site=site,name=d['name'],star=d['star'],floors=d['floors'],prescribed_fights=d['prescribedFights'],
        fixed_fights=d['fixedFights'],reward_draws_per_floor=d['trialsPerFloor'],xp_reference_lv=d['referenceLevel'],
        departure_fee_g=d['fee'],**{f'conditional_{k}':round(v,2) for k,v in parts.items()},
        replay_stage=';'.join(sorted({r['stage'] for r in control})),replay_n=len(control),replay_nonwins=dict(worst_control),
        **stat('replay_normal_q',(r['questions'] for r in battles if r['enemyClass']=='normal')),
        **stat('replay_boss_q',(r['questions'] for r in battles if r['enemyClass'] in ('midboss','boss'))),
        **stat('replay_route_fights',(r['battles'] for r in route)),
        **stat('replay_route_clear_q',(r['questions'] for r in clears)),
        replay_route_wipes=sum(r['wiped'] for r in route),replay_route_wipe_rate=frac(sum(r['wiped'] for r in route),len(route)),
        **stat('replay_route_shop_replacement_g',(sum(prices.get(i,0)*n for i,n in r['itemCounts'].items()) for r in route)),
        **stat('natural_normal_q',(r['questions'] for r in natural_rows if r['role']=='normal')),
        **stat('natural_boss_q',(r['questions'] for r in natural_rows if r['role'] in ('midboss','boss'))),
        **stat('natural_departure_fights',(r[1] for r in start)),
        **stat('natural_departure_q',(r[2] for r in start)),
        natural_departure_wipe_rate=frac(sum(r[0]=='wipe' for r in start),sum(r[0] is not None for r in start)),
        natural_local_reward_wins=len(reward),
        natural_local_rolled_g=round(mean(x['battleGold']+x['bountyGold'] for x in reward),2) if reward else None,
        natural_local_rolled_gear=round(mean(x['gear'] for x in reward),3) if reward else None,
        natural_local_rolled_material_units=round(mean(sum(x['materials'].values()) for x in reward),3) if reward else None,
        **stat('natural_shop_or_brew_transaction_g',costs[site]))
    target_win_questions=sum(r['questions'] for r in natural_rows if r['result']=='win')
    route_clear_q = [r['questions'] for r in clears]
    row['conditional_target_g_per_replay_clear_question']=frac(parts['gold'],median(route_clear_q)) if route_clear_q else None
    row['natural_local_g_rolled_per_win_question']=frac(sum(x['battleGold']+x['bountyGold'] for x in reward),target_win_questions)
    rows.append(row)
assert len(rows)==len({r['site'] for r in rows})==45
w=csv.DictWriter(sys.stdout,fieldnames=list(rows[0]),lineterminator='\n')
w.writeheader();w.writerows(rows)
