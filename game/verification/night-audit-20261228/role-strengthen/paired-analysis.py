#!/usr/bin/env python3
"""Paired fixed synthetic all-job role screen. Use descriptive intervals only."""
import argparse,csv,json,math,random,statistics as st
from pathlib import Path
from collections import defaultdict,Counter
P=argparse.ArgumentParser();P.add_argument('out');P.add_argument('inputs',nargs='+');P.add_argument('--strict',type=int,default=0,help='required n per job/site');args=P.parse_args()
rs=[];seen=set()
for p in args.inputs:
 for line in Path(p).read_text().splitlines():
  if not line.strip():continue
  r=json.loads(line);key=tuple(r[k] for k in ('policy','job','site','role','seed','acc'));assert key not in seen,key
  seen.add(key);rs.append(r)
lookup={tuple(r[k] for k in ('policy','job','site','role','seed','acc')):r for r in rs}
groups=defaultdict(list)
for r in rs:
 for site in ('ALL',r['site']):
  groups[(r['policy'],r['job'],r['comparison'],r['slot'],site)].append(r)
def mean(x):return round(st.mean(x),3) if x else None
def median(x):return round(st.median(x),3) if x else None
def wilson(w,n):
 if n==0:return None,None
 z=1.95996398454;p=w/n;c=(p+z*z/(2*n))/(1+z*z/n);h=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n)
 return round(100*(c-h),2),round(100*(c+h),2)
def strat_pair_ci(pairs,seed,iterations=4000):
 # Stratify by scenario so the two authored encounter contexts are not
 # resampled as if independent scenarios. Repeated draws per scenario only.
 strata=defaultdict(list)
 for a,b in pairs:strata[a['site']].append(int(a['outcome']=='win')-int(b['outcome']=='win'))
 rng=random.Random(seed);n=len(pairs);vals=[]
 for _ in range(iterations):
  su=sum(sum(rng.choices(v,k=len(v)))for v in strata.values())
  vals.append(100*su/n)
 vals.sort();return round(vals[int(.025*iterations)],2),round(vals[int(.975*iterations)-1],2)
def mc_nemar(better,worse):
 n=better+worse
 if not n:return 1.0
 return min(1.0,2*sum(math.comb(n,k)for k in range(min(better,worse)+1))/(2**n))
metrics=['questions','rounds','roleDamage','roleDamageTaken','roleHPRecoveredOnAction','roleMPRecoveredOnAction','roleMpSpent','roleControls','coverEvents','roleItems','roleEvades','slotTurns','roleRejected','partyHpPct','partyMpPct','alive','itemsUsed','damageTotal','damageTaken','recoveryTotal','enemyActions','rejected']
out=[]
for k,x in sorted(groups.items()):
 policy,job,ref,slot,site=k
 x.sort(key=lambda a:(a['site'],a['seed']))
 n=len(x);pairs=[]
 for a in x:
  key=(policy,ref,a['site'],a['role'],a['seed'],a['acc'])
  b=lookup.get(key);assert b is not None,key
  pairs.append((a,b))
 if args.strict:
  assert n==(args.strict if site!='ALL' else args.strict*len({a['site']for a in x})),(k,n)
  assert len(pairs)==n
 w=sum(a['outcome']=='win'for a in x);rw=sum(b['outcome']=='win'for a,b in pairs)
 better=sum(a['outcome']=='win'and b['outcome']!='win'for a,b in pairs);worse=sum(a['outcome']!='win'and b['outcome']=='win'for a,b in pairs)
 both=[a['questions']-b['questions']for a,b in pairs if a['outcome']==b['outcome']=='win']
 use=Counter();legal=Counter();refuse=Counter();reflegal=Counter()
 for a,b in pairs:use.update(a['uses']);legal.update(a['legal']);refuse.update(b['uses']);reflegal.update(b['legal'])
 ids=[i for i in use if i.startswith('V2-')];rids=[i for i in refuse if i.startswith('V2-')]
 wl,wh=wilson(w,n);rl,rh=wilson(rw,n);lo,hi=strat_pair_ci(pairs,'paired:'+policy+':'+job+':'+site)
 row=dict(policy=policy,job=job,comparison=ref,slot=slot,site=site,n=n,wins=w,winPct=round(100*w/n,3),wilson95Lo=wl,wilson95Hi=wh,refWins=rw,refWinPct=round(100*rw/n,3),refWilson95Lo=rl,refWilson95Hi=rh,pairedDeltaPP=round(100*(w-rw)/n,3),pairedBootstrap95Lo=lo,pairedBootstrap95Hi=hi,betterPairs=better,worsePairs=worse,bothWinPairs=len(both),bothWinQMedianDelta=median(both),mcNemarP=round(mc_nemar(better,worse),7),timeouts=sum(a['outcome']=='timeout'for a in x),referenceTimeouts=sum(b['outcome']=='timeout'for a,b in pairs),skillIdsUsed=len(ids),skillIdsLegal=sum(i.startswith('V2-')for i in legal),skillUseCount=sum(use[i]for i in ids),anySkillActivations=sum(any(i.startswith('V2-')and v for i,v in a['uses'].items())for a in x),referenceSkillIdsUsed=len(rids),referenceSkillUseCount=sum(refuse[i]for i in rids),skillUseById=';'.join(f'{i}={use[i]}'for i in sorted(ids)),neverChosenLegalIds=';'.join(sorted(i for i in legal if i.startswith('V2-')and i not in use)))
 for v in metrics:
  row[v+'Mean']=mean([a[v]for a,b in pairs]);row['ref'+v+'Mean']=mean([b[v]for a,b in pairs]);row[v+'DeltaMean']=mean([a[v]-b[v]for a,b in pairs])
 out.append(row)
# Holm-adjust within each policy/site over non-reference jobs; exploratory.
for ps in {(a['policy'],a['site'])for a in out}:
 a=sorted([r for r in out if (r['policy'],r['site'])==ps and r['job']!=r['comparison']],key=lambda r:r['mcNemarP']);last=0
 for i,r in enumerate(a):
  last=max(last,min(1,(len(a)-i)*r['mcNemarP']));r['holmP']=round(last,7)
 for r in out:
  if (r['policy'],r['site'])==ps and r['job']==r['comparison']:r['holmP']=None
fields=list(out[0]);fields.append('holmP') if 'holmP' not in fields else None
with open(args.out,'w',newline='')as f:
 w=csv.DictWriter(f,fields);w.writeheader();w.writerows(out)
print('rows',len(rs),'groups',len(out),'unique jobs',len({r['job']for r in rs}),'wins',sum(r['outcome']=='win'for r in rs),'timeouts',sum(r['outcome']=='timeout'for r in rs),'rejected',sum(r['rejected']for r in rs))
