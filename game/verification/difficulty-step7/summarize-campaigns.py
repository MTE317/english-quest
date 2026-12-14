"""Create paired group stats from evidence-layer campaigns.csv (no replay needed)."""
import argparse
import csv
import re
import statistics
from collections import defaultdict
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path)
parser.add_argument('step6', type=Path)
parser.add_argument('out', type=Path)
parser.add_argument('--public-ref', help='Exact current public runtime commit (allow measured drift vs #645, require complete matrix)')
args = parser.parse_args()
source, step6, out = args.source, args.step6, args.out
rows = list(csv.DictReader(source.open()))
if args.public_ref:
    assert re.fullmatch('[a-f0-9]{40}', args.public_ref)
    assert {row['commit'] for row in rows} == {args.public_ref}, 'wrong public runtime or mixed price regimes'
as_bool = lambda row, k: row[k] == 'true'
n = lambda row, k: int(row[k])
p50 = statistics.median

def p90(values):
    data = sorted(values)
    index = (len(data)-1) * .9
    lo = int(index)
    hi = min(lo+1, len(data)-1)
    return round(data[lo] + (data[hi]-data[lo]) * (index-lo), 2)

hist = {(r['profile'],r['seed']):r for r in csv.DictReader(step6.open())
        if r['arm']=='after' and r['accuracy']=='80' and r['diary']=='0' and r['composition']=='balanced'}
groups = defaultdict(dict)
key_fields = ['policy','composition','accuracy','target','site']
control = []
for r in rows:
    assert r['limit']=='300', ('wrong horizon',r['shard'])
    key = tuple(r[k] for k in key_fields)
    arm = r['arm'] + ('' if r['mode']=='all' else ':'+r['mode'])
    g = groups[key].setdefault(arm,{})
    seed = n(r,'seed')
    assert seed not in g, ('duplicate summary seed',key,arm,seed)
    g[seed] = r
    if key[1:]==('balanced','0.8','main','all') and arm=='A':
        baseline = hist[(r['policy'],r['seed'])]
        actual = (r['fights'],r['questions'],r['wipes'],as_bool(r,'finalKilled'))
        expected = (baseline['fights'],baseline['questions'],baseline['wipes'],baseline['finalWon']=='1')
        if not args.public_ref:
            assert actual==expected, ('A drift from #645 baseline',key,seed,actual,expected)
        values = {}
        for label, old, new in zip(('fights','questions','wipes','finalKilled'), expected, actual):
            values[label+'645'] = int(old)
            values[label+'Current'] = int(new)
            values[label+'Delta'] = int(new) - int(old)
        control.append(dict(policy=r['policy'], seed=seed, commit=r['commit'], **values))
assert len(control)==36, ('incomplete independent core baseline',len(control))

if args.public_ref:
    expected = {}
    def expect(policy, comp, rate, target, arms, seeds):
        expected[(policy, comp, rate, target, 'all')] = {arm: set(seeds) for arm in arms}
    for policy in ('beginner','standard','expert'):
        expect(policy,'balanced','0.8','main','ABCD',range(1,13))
    for key in ('map3_ocean_palace','map5_sealed_corridor','map5_abandoned_foundry','map5_central_elevator',
                'map5_ancient_city_heart','map5_sector_zero'):
        expect('beginner' if key.endswith('_zero') else 'standard','balanced','0.8',key,'ABCD',range(21,24))
    for rate in ('0.6','1'):
        expect('standard','balanced',rate,'main','AC',range(1,7))
    for comp in ('physical','magic','defense','control'):
        expect('standard',comp,'0.8','main','AC',range(1,5))
    observed = {key: {arm: set(seeds) for arm,seeds in arms.items()} for key,arms in groups.items() if key[-1]=='all'}
    assert observed == expected, ('incomplete or unexpected public matrix',
        {key: (target, observed.get(key)) for key,target in expected.items() if target!=observed.get(key)},
        set(observed)-set(expected))

result=[]
for key, arms in sorted(groups.items()):
    if 'A' not in arms: continue
    site=key[-1]
    for arm, runs in sorted(arms.items()):
        if arm=='A':continue
        assert set(runs)<=set(arms['A']), (key,arm,'unmatched seed')
        baseline=[arms['A'][seed] for seed in sorted(runs)]
        tested=[runs[seed] for seed in sorted(runs)]
        counts=lambda rs,k: sum(n(r,k) for r in rs)
        obs=lambda rs: sum(as_bool(r,'started') for r in rs)
        completed=lambda r: as_bool(r,'finalKilled') if site=='all' else n(r,'expeditionsCleared')>0
        flips=lambda old,new: sum(completed(r0)==old and completed(r1)==new for r0,r1 in zip(baseline,tested))
        qs0=[n(r,'questions') for r in baseline if as_bool(r,'started')]
        qs1=[n(r,'questions') for r in tested if as_bool(r,'started')]
        delta=lambda k: [n(after,k)-n(before,k) for before,after in zip(baseline,tested)
                         if as_bool(before,'started') and as_bool(after,'started')]
        med=lambda xs: p50(xs) if xs else ''
        row=dict(zip(key_fields,key))
        row.update(arm=arm,pairs=len(runs),observedA=obs(baseline),observedOther=obs(tested),
                   reachedFinalA=sum(as_bool(r,'finalReached') for r in baseline),
                   reachedFinalOther=sum(as_bool(r,'finalReached') for r in tested),
                   completedA=sum(map(completed,baseline)),completedOther=sum(map(completed,tested)),
                   gain=flips(False,True),loss=flips(True,False),
                   bossAttemptsA=counts(baseline,'bossAttempts'),bossAttemptsOther=counts(tested,'bossAttempts'),
                   bossWinsA=counts(baseline,'bossWins'),bossWinsOther=counts(tested,'bossWins'),
                   qP50A=med(qs0),qP50Other=med(qs1),qP90A=p90(qs0) if qs0 else '',qP90Other=p90(qs1) if qs1 else '',
                   deltaQ=med(delta('questions')),deltaFights=med(delta('fights')),deltaWipes=med(delta('wipes')),
                   deltaGear=med(delta('gearUpdates')),deltaSkill=med(delta('skillActivations')) if site.startswith('star_') or site=='all' else '',
                   costs=counts(tested,'goldSpent'),stock=counts(tested,'itemsProduced'),activated=counts(tested,'itemsActivated'),
                   itemDamage=counts(tested,'itemDamage'),applications=counts(tested,'applied'))
        result.append(row)
assert result
out.parent.mkdir(parents=True,exist_ok=True)
with out.open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=result[0].keys(), lineterminator="\n")
    w.writeheader()
    w.writerows(result)
if args.public_ref:
    controls = out.with_name(out.stem + '-control-vs-645.csv')
    with controls.open('w',newline='') as f:
        w=csv.DictWriter(f,fieldnames=control[0].keys())
        w.writeheader()
        w.writerows(sorted(control,key=lambda row:(row['policy'],row['seed'])))
    print(f'{len(control)} core A seeds paired against #645 (retail prices changed); {len(result)} paired grouped rows.')
else:
    print(f'{len(control)} core A seeds match #645; {len(result)} paired grouped rows.')
