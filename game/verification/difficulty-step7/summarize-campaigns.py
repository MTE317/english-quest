"""Create paired group stats from evidence-layer campaigns.csv (no replay needed)."""
import csv
import statistics
import sys
from collections import defaultdict
from pathlib import Path

source, step6, out = map(Path, sys.argv[1:4])
rows = list(csv.DictReader(source.open()))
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
a_matched = 0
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
        assert actual==expected, ('A drift from #645 baseline',key,seed,actual,expected)
        a_matched+=1
assert a_matched==36, ('incomplete independent core baseline',a_matched)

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
    w=csv.DictWriter(f,fieldnames=result[0].keys())
    w.writeheader()
    w.writerows(result)
print(f'{a_matched} core A seeds match #645; {len(result)} paired grouped rows.')
