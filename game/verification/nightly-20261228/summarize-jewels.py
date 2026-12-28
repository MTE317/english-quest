#!/usr/bin/env python3
import json,csv,statistics,sys
from collections import defaultdict,Counter
from pathlib import Path
if len(sys.argv)<3: raise SystemExit('usage: summary.csv input.jsonl...')
pairs=defaultdict(dict)
for fn in sys.argv[2:]:
 for line in Path(fn).read_text().splitlines():
  r=json.loads(line);k=(r['star'],r['stage'],r['site'],r['seed'],r['acc'])
  if r['slots'] in pairs[k]: raise ValueError(f'duplicate {k} slots {r["slots"]}')
  pairs[k][r['slots']]=r
groups=defaultdict(list)
for k,rows in pairs.items():
 if set(rows)==set(range(4)):
  groups[(k[0],k[1],k[4])].append(rows)
  groups[('ALL',k[1],k[4])].append(rows)
  groups[('ALL',k[1],'ALL')].append(rows)
out=[]
for (star,stage,acc),ps in groups.items():
 for s in range(4):
  rs=[p[s]for p in ps]; cmp=[(p[s],p[s-1])for p in ps]if s else []
  both=[r['questions']-b['questions']for r,b in cmp if r['outcome']==b['outcome']=='clear']
  material=lambda r:sum(r['keptMaterials'].values())
  jewel=lambda r:sum(v for k,v in r['keptMaterials'].items()if k.startswith('adventure_jewel_'))
  mean=lambda k:round(statistics.mean(r[k]for r in rs),3)
  out.append(dict(star=star,stage=stage,acc=acc,slots=s,n=len(rs),clears=sum(r['outcome']=='clear'for r in rs),loss=sum(r['outcome']=='loss'for r in rs),timeouts=sum(r['outcome']=='timeout'for r in rs),incrementalClearGain=sum(r['outcome']=='clear'and b['outcome']!='clear'for r,b in cmp),incrementalClearLoss=sum(r['outcome']!='clear'and b['outcome']=='clear'for r,b in cmp),bothClearN=len(both),bothClearQDeltaMean=round(statistics.mean(both),3)if both else '',bothClearQDeltaMedian=statistics.median(both)if both else '',questionsMean=mean('questions'),battlesMean=mean('battles'),hpMean=mean('hp'),mpMean=mean('mp'),itemsMean=mean('itemsUsed'),hpSpentMean=mean('hpSpent'),mpSpentMean=mean('mpSpent'),goldFeeMean=mean('spentG'),jewelsSpentMean=mean('paidJ'),netGoldMean=mean('netG'),keptGearMean=mean('keptGear'),keptMaterialsMean=round(statistics.mean(material(r)for r in rs),3),keptJewelsMean=round(statistics.mean(jewel(r)for r in rs),3),buffActiveBattles=sum(sum(r['slotBattles'].values())for r in rs),wardRelevantActions=sum(sum(v for k,v in r['slotEnemyActions'].items()if k.startswith('element_guard'))for r in rs),statusRelevantActions=sum(sum(v for k,v in r['slotEnemyActions'].items()if k.startswith('status_guard'))for r in rs),wardRelevantRoutes=sum(any(k.startswith('element_guard') and v for k,v in r['slotEnemyActions'].items())for r in rs),statusRelevantRoutes=sum(any(k.startswith('status_guard') and v for k,v in r['slotEnemyActions'].items())for r in rs),budgetBlocked=sum(r['budgetBlocked']for r in rs),blockedCommands=sum(r['blocked']for r in rs)))
with open(sys.argv[1],'w')as f:
 w=csv.DictWriter(f,fieldnames=out[0].keys());w.writeheader();w.writerows(out)
print('complete groups',sum(set(x)==set(range(4))for x in pairs.values()),'incomplete',sum(set(x)!=set(range(4))for x in pairs.values()))
