"""Stateless, paired STEP7 release screen. Flags prompt review, not automatic deployment."""
import argparse
import csv
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import median

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('campaigns',type=Path)
p.add_argument('runtime',help='single exact runtime SHA; never aggregate different fees')
p.add_argument('output',type=Path)
a=p.parse_args()
rows=list(csv.DictReader(a.campaigns.open()))
assert rows and {r['commit'] for r in rows}=={a.runtime},'mixed/absent runtime'
core=defaultdict(dict)
for r in rows:
    if (r['mode'],r['composition'],r['accuracy'],r['target'],r['site'])!=('all','balanced','0.8','main','all'):
        continue
    assert int(r['limit'])==300
    k=(r['policy'],r['arm'])
    seed=int(r['seed']); assert seed not in core[k], ('duplicate',k,seed)
    core[k][seed]=r
assert set(core)=={(p,arm) for p in ('beginner','standard','expert') for arm in 'ABCD'}
assert all(set(v)==set(range(1,13)) for v in core.values()), 'incomplete paired matrix'

def number(row,key):
    return int(row[key])
def won(row):
    return row['finalKilled']=='true'
def reached(row):
    return row['finalReached']=='true'
def paired_p(losses,gains):
    n=losses+gains
    return min(1.,2*sum(math.comb(n,k) for k in range(min(losses,gains)+1))/2**n)
def med_delta(pair,key):
    return median([number(after,key)-number(before,key) for before,after in pair])
def outcome_pairs(pair,predicate):
    gains=sum(not predicate(before) and predicate(after) for before,after in pair)
    losses=sum(predicate(before) and not predicate(after) for before,after in pair)
    return gains,losses

report=[]
for policy in ('beginner','standard','expert'):
    tested=core[policy,'C']
    active=sum(number(r,'itemsActivated') for r in tested.values())
    for arm in 'ABD':
        base=core[policy,arm]
        pair=[(base[i],tested[i]) for i in sorted(base)]
        gain,loss=outcome_pairs(pair,won)
        reach_gain,reach_loss=outcome_pairs(pair,reached)
        median_questions=median([number(r,'questions') for r in base.values()])
        delta_q=med_delta(pair,'questions')
        delta_w=med_delta(pair,'wipes')
        flags=[]
        if loss-gain>=2:flags.append('net-final-losses')
        if reach_loss-reach_gain>=2:flags.append('net-final-access-losses')
        if delta_w>=1:flags.append('more-wipes')
        if median_questions and delta_q/median_questions>=.10:flags.append('more-questions')
        if not active:flags.append('candidate-not-exercised')
        report.append(dict(policy=policy,compare=arm+'→C',paired=len(pair),
          reachedBase=sum(map(reached,base.values())),reachedCandidate=sum(map(reached,tested.values())),
          killedBase=sum(map(won,base.values())),killedCandidate=sum(map(won,tested.values())),
          gain=gain,loss=loss,exactPairedP=round(paired_p(loss,gain),6),
          bothReached=sum(reached(x) and reached(y) for x,y in pair),
          extraQuestionsMedian=delta_q,extraWipesMedian=delta_w,extraGearMedian=med_delta(pair,'gearUpdates'),
          candidateActivations=active,
          candidateExtraPolicyGoldMedian=median([number(r,'goldSpent') for r in tested.values()]),
          flags=flags))
a.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({f"{r['policy']} {r['compare']}":r['flags'] for r in report},ensure_ascii=False))
