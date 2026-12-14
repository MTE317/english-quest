"""Summarize actual STEP8 campaigns by seed-paired cohort and observed star."""
import argparse
from collections import defaultdict
import csv
import json
import statistics

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('ledger')
p.add_argument('out')
p.add_argument('--partial',action='store_true',help='Use only for smoke/debug, no completeness claim')
o=p.parse_args()
with open(o.ledger,newline='') as f:
    data=list(csv.DictReader(f))
assert data and len({r['commit'] for r in data})==1,'empty or mixed-runtime ledger'
seen=set()
sections=defaultdict(list)
whole=defaultdict(set)
lookup={}
def is_true(s):
    return s.lower()=='true'
def pct(values,p):
    values=sorted(values)
    if not values:return None
    q=(len(values)-1)*p
    i=int(q)
    return round(values[i]+(values[min(i+1,len(values)-1)]-values[i])*(q-i),2)

for r in data:
    policy,rate,seed,star=r['policy'],int(round(float(r['accuracy'])*100)),int(r['seed']),r['star']
    key=(policy,rate,seed,star)
    assert key not in seen,('duplicate',key)
    seen.add(key)
    section='holdout' if seed>=101 else 'primary' if rate==80 else 'sensitivity'
    sections[policy,rate,section,star].append(r)
    if star=='all':whole[policy,rate,section].add(seed)
    lookup[key]=r

if not o.partial:
    from matrix import matrix
    wanted=defaultdict(set)
    for row in matrix()['include']:
        wanted[row['policy'],row['rate'],row['cohort']].update(range(row['start'],row['start']+row['count']))
    assert dict(whole)==dict(wanted),('Incomplete matrix; do not report as complete',
        {k:sorted(v-whole.get(k,set())) for k,v in wanted.items() if v-whole.get(k,set())})
    assert len(seen)==8*sum(len(v) for v in wanted.values()),'Missing or extra star rows'

fields=('battleGold','bountyGold','bankedGold','startGold','bossClearGold','lastTownGold','finalGold','shopGold',
        'alchemyGold','enhanceGold','enchantGold','rerollGold','guildGold','guildPurchases','saleGold',
        'wipeLostGold','wipes','fights','questions','gearUpdates','tripsWithEssentialMisses')
res=[]
for (policy,rate,cohort,star),rows in sorted(sections.items()):
    samples=[r for r in rows if is_true(r['reached'])]
    pairs=[]
    for r in samples:
        other=lookup.get(('standard',rate,int(r['seed']),star))
        if other and is_true(other['reached']):pairs.append((r,other))
    out=dict(policy=policy,accuracy=rate,cohort=cohort,star=star,series=len(rows),observed=len(samples),
             pairedWithStandard=len(pairs),bossAttempts=sum(int(x['bossAttempts']) for x in samples),
             bossWins=sum(int(x['bossWins']) for x in samples),
             finalKilledSeries=sum(int(x['finalKills'])>0 for x in samples),
             observedRecovery10=sum(int(x['wipesObserved10']) for x in samples),
             winsAfterWipe10=sum(int(x['wipesWithWinWithin10']) for x in samples),
             bossWinGain=sum(int(a['bossWins'])>0 and int(b['bossWins'])==0 for a,b in pairs),
             bossWinLoss=sum(int(a['bossWins'])==0 and int(b['bossWins'])>0 for a,b in pairs),
             pairedQuestionDelta=pct([int(a['questions'])-int(b['questions']) for a,b in pairs],.5))
    for field in fields:
        values=[int(r[field]) for r in samples if r[field]!='']
        out[field+'P50']=pct(values,.5)
        out[field+'P90']=pct(values,.9)
    res.append(out)

with open(o.out,'w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=res[0]);w.writeheader();w.writerows(res)
print(f'{len(data)} ledger rows, {len(res)} cohort rows; '+('PARTIAL' if o.partial else 'complete'))
