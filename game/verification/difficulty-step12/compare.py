"""Decision view of paid campaign/gear comparison. Counts paired trajectories, not fights."""
import argparse
import csv
from collections import defaultdict
from statistics import median

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('paired_ledger')
p.add_argument('per_star_ledger')
p.add_argument('out')
a=p.parse_args()
fields=('arm','cohort')
pairs=defaultdict(list)
with open(a.paired_ledger,newline='',encoding='utf-8') as f:
 for r in csv.DictReader(f):
  if r['profile'] in ['standard','expert']:
   pairs[tuple(r[n] for n in fields)].append(r)
star=defaultdict(list)
with open(a.per_star_ledger,newline='',encoding='utf-8') as f:
 for r in csv.DictReader(f):
  if r['profile'] in ['standard','expert']:
   star[tuple(r[n] for n in fields)].append(r)
indexes={tuple(r[n] for n in ['cohort','profile','seed']):r for (arm,c),rs in pairs.items() if arm=='A' for r in rs}
rows=[]
for k,group in sorted(pairs.items()):
 arm,c=k
 assert len(group)==6 and len(star[k])==42
 both=[r for r in group if r['finalCleared']==r['controlCleared']=='1']
 controls=[indexes[tuple(r[n] for n in ('cohort','profile','seed'))] for r in group]
 value=lambda name,n: sum(int(r[name]) for r in n)
 total=lambda name: value(name,group)
 equipped=lambda name:sum(int(r[name]) for r in star[k] if r[name]!='')
 out={'arm':arm,'cohort':c,'series':len(group),'finalCleared':total('finalCleared'),'controlFinalCleared':total('controlCleared'),
      'bothCleared':len(both),'questionDeltaP50BothCleared':median([int(r['questionDelta']) for r in both]) if both else None,
      'wipes':total('wipes'),'controlWipes':value('wipes',controls),'fights':total('battles'),'controlFights':value('battles',controls),
      'enhanceCount':total('enhanceCount'),'controlEnhanceCount':value('enhanceCount',controls),
      'enhanceGold':total('enhanceGold'),'controlEnhanceGold':value('enhanceGold',controls),
      'essentialOutages':total('essentialOutages'),'controlEssentialOutages':value('essentialOutages',controls),
      'priorStarWeaponsAtChangePlus3':equipped('nextPriorStarWeaponsPlus3'),
      'priorStarWeaponsAtChangePlus10':equipped('nextPriorStarWeaponsPlus10'),
      'movedFromLowerEnhanced':equipped('switchFromEnhancedLower')}
 rows.append(out)
assert len(rows)==14
with open(a.out,'w',encoding='utf-8',newline='') as f:
 w=csv.DictWriter(f,fieldnames=rows[0].keys(),lineterminator='\n');w.writeheader();w.writerows(rows)
