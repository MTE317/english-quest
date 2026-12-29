#!/usr/bin/env python3
"""Paired report on native-engine trial data; no claims on unpaired cells."""
import json, sys, csv, math, statistics as st
from collections import defaultdict
from pathlib import Path
if len(sys.argv)<3: raise SystemExit("usage: summarize.py OUTPUT_DIR jsonl...")
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
rows=[json.loads(l) for p in sys.argv[2:] for l in open(p) if l.strip()]
rec=[r for r in rows if r['kind']=='recommendation']; bat=[r for r in rows if r['kind']=='battle']
def rk(r): return tuple(r[k] for k in ['mode','star','job','profile','locked'])+(bool(r.get('pressure')),)
def bk(r): return rk(r)+tuple(r[k] for k in ['accuracy','seed','role','site','floor'])
def paired(rows,key):
    g=defaultdict(dict)
    for r in rows:
        k=key(r); v=r['variant']
        if v in g[k]: raise ValueError(f'duplicate {k}/{v}')
        g[k][v]=r
    return g
def mean(ns):return round(st.mean(ns),3) if ns else None
def percentile(ns,p):return round(sorted(ns)[math.ceil(len(ns)*p)-1],3) if ns else None
def wilson(k,n):
    if not n:return [None,None]
    z=1.96;ph=k/n;den=1+z*z/n;ctr=(ph+z*z/(2*n))/den;d=z*math.sqrt(ph*(1-ph)/n+z*z/(4*n*n))/den
    return [round(max(0,ctr-d)*100,2),round(min(1,ctr+d)*100,2)]
def write(name,rows):
    if not rows:return
    with open(out/name,'w') as f:
        w=csv.DictWriter(f,list(rows[0]));w.writeheader();w.writerows(rows)
recg=paired(rec,rk); batg=paired(bat,bk)
rsummary=[]
for k,v in recg.items():
    for name,x in v.items():
        a=x['after']; b=x['before']; score=(x.get('scores') or {}).get('after')
        wide=(v.get('wide',{}).get('scores') or {}).get('after'); exact=(v.get('exact',{}).get('scores') or {}).get('after')
        rsummary.append(dict(zip(['mode','star','job','profile','locked','pressure'],k))|dict(variant=name,legalJobAt=x['legalJobAt'],eligibleSkills=len(a['skills']['enabled']),skillSlots=a['skills']['total'],lostSkills=len(set(b['skills']['enabled'])-set(a['skills']['enabled'])),gearChanges=sum((z or {}).get('uid')!=(b['equip'][s] or {}).get('uid') for s,z in a['equip'].items()),loadoutChanges=int(a['stones']!=b['stones']),weightUtil=round(a['weight']['total']/a['weight']['cap'],3),stoneUtil=round(a['stoneCapacity']['used']/a['stoneCapacity']['capacity'],3),elapsed=x['elapsed'],elapsedCpu=x.get('elapsedCpu'),score=score,wideScore=wide,exactScore=exact,scoreRatio=(score/wide if score is not None and wide and score>=0 and wide>0 else None),exactRatio=(score/exact if score is not None and exact and score>=0 and exact>0 else None)))
write('loadout-ledger.csv',rsummary)
# Strict same-seed pairing; missing arms never enter paired comparison.
summ=[]
for groupkeys in [('mode','pressure','star','role','accuracy'),('mode','pressure','job'),('mode','pressure','profile','locked'),('mode','pressure')]:
    groups=defaultdict(list)
    for v in batg.values():
        if 'old' not in v or 'new' not in v or 'wide' not in v:continue
        a=v['old']; group=tuple(a.get(k,False) for k in groupkeys)
        if any(x['enemies']!=a['enemies'] for x in v.values()):raise ValueError('different encounter')
        groups[group].append(v)
    for group,cells in sorted(groups.items()):
        n=len(cells);p={'group':'/'.join(groupkeys),'key':'/'.join(map(str,group)),'n':n}
        for name in ['old','new','wide']:
            x=[c[name] for c in cells];wins=sum(r['outcome']=='win' for r in x);p[name+'_wins']=wins;p[name+'_winPct']=round(100*wins/n,3);lo,hi=wilson(wins,n);p[name+'_ciLow']=lo;p[name+'_ciHigh']=hi
            for k in ['rounds','questions','incoming','outgoing','healingObserved','hpSpent','mpSpent','knockouts','endingKnockouts','statusEnters','blocked']:
                p[name+'_'+k]=mean([r[k] for r in x])
        for z in ['old','wide']:
            p['new_only_vs_'+z]=sum(c['new']['outcome']=='win' and c[z]['outcome']!='win' for c in cells)
            p[z+'_only_vs_new']=sum(c[z]['outcome']=='win' and c['new']['outcome']!='win' for c in cells)
        summ.append(p)
write('matched-battles.csv',summ)
speed=[]
for mode,profile,locked,variant in sorted(set((r['mode'],r['profile'],r['locked'],r['variant']) for r in rsummary)):
    q=[r for r in rsummary if (r['mode'],r['profile'],r['locked'],r['variant'])==(mode,profile,locked,variant)]
    times=[r['elapsed'] for r in q];target=1000 if mode=='both' else 300
    speed.append(dict(mode=mode,profile=profile,locked=locked,variant=variant,n=len(times),mean=mean(times),p50=percentile(times,.5),p90=percentile(times,.9),max=max(times),targetMs=target,within=sum(t<=target for t in times),lostSkillTotal=sum(r['lostSkills'] for r in q),scoreMeanRatio=mean([r['scoreRatio'] for r in q if r['scoreRatio'] is not None])))
write('processing-time.csv',speed)
print(json.dumps({'recommendations':len(rec),'battleRuns':len(bat),'allRecommendationCells':len(recg),'completeRecommendationCells':sum(all(x in v for x in ['old','new','wide']) for v in recg.values()),'allBattleCells':len(batg),'completeBattleCells':sum(all(x in v for x in ['old','new','wide']) for v in batg.values()),'jobStarCoverage':len(set((r['star'],r['job']) for r in rec))},ensure_ascii=False))
