#!/usr/bin/env python3
import argparse,json,statistics as s,math,csv
from collections import defaultdict,Counter
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('dest');p.add_argument('--final',action='store_true');args=p.parse_args()
src=Path(args.source);out=Path(args.dest);out.mkdir(parents=True,exist_ok=True)
def read(name):
 path=src/(name+'.jsonl')
 if not path.exists():return []
 rows=[]
 for line in path.read_text().splitlines():
  try:rows.append(json.loads(line))
  except json.JSONDecodeError:break
 return rows
def mean(xs):return round(s.mean(xs),3) if xs else None
def median(xs):return round(s.median(xs),3) if xs else None
def p90(xs):return sorted(xs)[math.ceil(.9*len(xs))-1] if xs else None
def write(name,rows):
 if not rows:return
 with (out/(name+'.csv')).open('w') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def amount(r,prefix):return sum(v for k,v in r['materials'].items() if k.startswith(prefix))
def tier(star):return ['low','mid','high'][(star-1)//4]
def compare(a,b):
 req=lambda x:(x['site'],x['first'],x['trial'],x['seed']);a={req(x):x for x in a};b={req(x):x for x in b};keys=a.keys()&b.keys()
 p=['enemyIds','earnedGold','banked','gearSignature']
 return {'paired':len(keys),**{v:sum(a[k].get(v)==b[k].get(v) for k in keys if v in a[k] and v in b[k]) for v in p},'nonMagicMaterialMatches':sum({i:n for i,n in a[k]['materials'].items() if not i.startswith('ms_')}=={i:n for i,n in b[k]['materials'].items() if not i.startswith('ms_')} for k in keys),'magicMaterialMatches':sum({i:n for i,n in a[k]['materials'].items() if i.startswith('ms_')}=={i:n for i,n in b[k]['materials'].items() if i.startswith('ms_')} for k in keys)}
rng={'preShimOldNew':compare(read('old-settle-b264'),read('new-settle')),'dedicatedStream':compare(read('rng-0'),read('rng-1'))}
if read('final-settle'):rng['postShimOldNew']=compare(read('old-rng-settle'),read('final-settle'))
(out/'rng-pairs.json').write_text(json.dumps(rng,indent=2))
settle=[]
for name in ['old-settle-b264','new-settle','final-settle','new-effects-reference','new-effects-3slot','final-effects-reference','final-effects-3slot','final-lowstar-decay']:
 rows=read(name)
 for star in sorted({x['star'] for x in rows}):
  for first in [True,False]:
   q=[x for x in rows if x['star']==star and x['first']==first]
   if not q:continue
   settle.append(dict(source=name,star=star,first=first,n=len(q),battles=mean([x['battles'] for x in q]),bounties=mean([x['bounties'] for x in q]),coreAvg=mean([x['materials'].get('ms_core_'+tier(star),0) for x in q]),imprintAvg=mean([amount(x,'ms_imprint_') for x in q]),uniqueAvg=mean([amount(x,'ms_unique_') for x in q]),catalystAvg=mean([amount(x,'ms_catalyst_') for x in q]),gearAvg=mean([x['banked'] for x in q]),goldGross=mean([x.get('grossGold',x['earnedGold']) for x in q]),effectGold=mean([x.get('effectGold',0) for x in q]),net70=mean([x['saleScenarios']['0.7']['netGold'] for x in q]),net30=mean([x['saleScenarios']['0.3']['netGold'] for x in q])))
write('settlement-statistics',settle)
uniform=[];target=[]
for name in ['old-economy','new-economy','final-economy','final-rare-target']:
 rows=read(name)
 for st in sorted({x['star'] for x in rows}):
  for kind in ['uniform','main-conditional']:
   for sale in [.7,.3]:
    q=[x for x in rows if x['kind']==kind and x['star']==st and x['sale']==sale]
    if not q:continue
    uniform.append(dict(source=name,kind=kind,star=st,sale=sale,n=len(q),coreOnlyMean=mean([x['coreOnly'] for x in q]),craftMean=mean([x['crafted'] for x in q]),craftMedian=median([x['crafted'] for x in q]),craftP90=p90([x['crafted'] for x in q]),craftAny=sum(x['crafted']>0 for x in q),startGold=mean([x['startingGold'] for x in q]),remainingGold=mean([x['endingGold'] for x in q]),battleG=mean([x['battleAndSettlementGold'] for x in q]),saleG=mean([x['saleGold'] for x in q]),craftG=mean([x['craftGold'] for x in q]),trips=mean([x['trips'] for x in q]),battles=mean([x['battles'] for x in q])))
 for grade in ['low','mid','high']:
  for group in ['all','blade','assault','reach','ranged','focus','ALL']:
   for qty in [1,6,12]:
    q=[x for x in rows if x['kind']=='target' and x['tier']==grade and (group=='ALL' or x['group']==group) and x['qty']==qty]
    if not q:continue
    n=len(q);completed=[x['firstEnough'] for x in q if x['success']]; capped=[x['firstEnough'] if x['success'] else 81 for x in q]
    shortage=Counter('gold' if k=='gold' else k.split('_')[1] for x in q for k in x['shortages'])
    target.append(dict(source=name,grade=grade,group=group,qty=qty,n=n,success=len(completed),within10=sum(x<=10 for x in completed),within10Pct=round(100*sum(x<=10 for x in completed)/n,2),censored=n-len(completed),meanLowerBound=mean(capped),medianLowerBound=median(capped),p90LowerBound=p90(capped),shortages=json.dumps(shortage,ensure_ascii=False),gold=mean([x['endingGold'] for x in q])))
write('conditional-economy',uniform);write('targeted-recipes',target)
# Battles compare only matching cells with actual same enemy IDs, not all sampled encounters.
def get_battle(names):
 r={}
 for n in names:
  for x in read(n):
   if x['kind']!='battle':continue
   k=(x['star'],x['mode'],x['accuracy'],x['role'],x['site'],x['floor'],x['seed']);r[k]=x
 return r
old=get_battle(['old-battle','old-battle-upper'])
new=get_battle(['new-battle-low','new-battle-mid','new-battle-upper'])
final=get_battle(['final-battle-low','final-battle-upper','final-battle-mid','final-battle-12'])
battle=[]
for label,a,b in [('pre-shim',old,new),('post-shim',old,final)]:
 keys=a.keys()&b.keys()
 for star in ['all']+list(range(1,13)):
  for mode in ['none','stock']:
   q=[(a[k],b[k]) for k in keys if (star=='all' or k[0]==star) and k[1]==mode and a[k]['enemies']==b[k]['enemies']]
   if not q:continue
   row=dict(version=label,star=star,mode=mode,n=len(q),oldWins=sum(x['outcome']=='win' for x,y in q),newWins=sum(y['outcome']=='win' for x,y in q),newOnly=sum(y['outcome']=='win' and x['outcome']!='win' for x,y in q),oldOnly=sum(x['outcome']=='win' and y['outcome']!='win' for x,y in q))
   for m in ['rounds','questions','incoming','outgoing','mpSpent','hpSpent','knockouts','crafted','blocked']:
    row['old_'+m]=mean([x.get(m,0) for x,y in q]);row['new_'+m]=mean([y.get(m,0) for x,y in q])
   battle.append(row)
detail=[]
for label,a,b in [('pre-shim',old,new),('post-shim',old,final)]:
 for star in range(1,13):
  for role in ['normal','boss','bounty']:
   for accuracy in [1,.9,.8]:
    for mode in ['none','stock']:
     q=[(a[k],b[k]) for k in a.keys()&b.keys() if k[:4]==(star,mode,accuracy,role) and a[k]['enemies']==b[k]['enemies']]
     if not q:continue
     row=dict(version=label,star=star,role=role,accuracy=accuracy,mode=mode,n=len(q),oldWins=sum(x['outcome']=='win' for x,y in q),newWins=sum(y['outcome']=='win' for x,y in q))
     for m in ['rounds','questions','incoming','outgoing','mpSpent','hpSpent','knockouts','crafted','blocked']:
      row['old_'+m]=mean([x.get(m,0) for x,y in q]);row['new_'+m]=mean([y.get(m,0) for x,y in q])
     detail.append(row)
write('paired-battles-detail',detail)
write('paired-battles',battle)
natural=[]
for name,names in [('old',['old-natural-100']),('pre-shim',['new-natural-100']),('post-shim-capped',['final-natural-100','final-natural-long']),('cap-repaired-branch',['final-natural-100','final-natural-long','repaired-natural']),('cap-repaired-fresh',['fresh-repaired'])]:
 rows={}
 for n in names:
  for x in read(n):
   if x.get('type')=='trip':rows[x['trip']]=x
 for star in range(1,13):
  q=sorted((x for x in rows.values() if x['star']==star),key=lambda x:x['trip'])
  if not q:
   natural.append(dict(version=name,star=star,visited=False,trips=0,battles=0,wins=0,questions=0,clears=0,wipes=0,firstTrip=None,lastTrip=None,firstLv=None,lastLv=None,lastGold=None,magicCrafted=0,magicSpend=0))
   continue
  natural.append(dict(version=name,star=star,visited=True,trips=len(q),battles=sum(x['battles'] for x in q),wins=sum(x['won'] for x in q),questions=sum(x['q'] for x in q),clears=sum(x['outcome']=='clear' for x in q),wipes=sum(x['outcome']=='loss' for x in q),firstTrip=q[0]['trip'],lastTrip=q[-1]['trip'],firstLv=mean(q[0]['startLvs']),lastLv=mean(q[-1]['lvs']),lastGold=q[-1]['gold'],magicCrafted=sum(x.get('spentTown',{}).get('magicCrafted',0) for x in q),magicSpend=sum(x.get('spentTown',{}).get('magicSpend',0) for x in q)))
write('natural-progress',natural)
print(json.dumps({'rng':rng,'oldBattleCount':len(old),'preShimBattleCount':len(new),'postShimBattleCount':len(final),'uniformRows':len(uniform),'targetRows':len(target)},ensure_ascii=False))
