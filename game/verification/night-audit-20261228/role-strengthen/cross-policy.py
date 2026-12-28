#!/usr/bin/env python3
import csv,json,pathlib,random,statistics as st,collections,math
p=pathlib.Path(__file__).resolve().parent
def load(f):return [json.loads(l) for l in (p/f).read_text().splitlines()]
def map_rows(rs):return {(r['job'],r['site'],r['seed']):r for r in rs}
def pair_summary(a,b,label):
 n=len(a);assert len(b)==n;keys=[(r['job'],r['site'],r['seed'])for r in a];bb=map_rows(b);assert set(keys)==set(bb)
 pairs=[(r,bb[k])for r,k in zip(a,keys)]
 better=sum(x['outcome']!='win'and y['outcome']=='win'for x,y in pairs);worse=sum(x['outcome']=='win'and y['outcome']!='win'for x,y in pairs)
 w1=sum(x['outcome']=='win'for x,y in pairs);w2=sum(y['outcome']=='win'for x,y in pairs)
 strata=collections.defaultdict(list)
 for x,y in pairs:strata[x['site']].append(int(y['outcome']=='win')-int(x['outcome']=='win'))
 rng=random.Random(label);vals=[]
 for _ in range(4000):vals.append(100*sum(sum(rng.choices(v,k=len(v)))for v in strata.values())/n)
 vals.sort()
 ua=collections.Counter();ub=collections.Counter()
 for x,y in pairs:ua.update(x['uses']);ub.update(y['uses'])
 sa=[k for k in ua if k.startswith('V2-')];sb=[k for k in ub if k.startswith('V2-')]
 out=dict(comparison=label,job=a[0]['job'],n=n,winsBefore=w1,winsAfter=w2,betterPairs=better,worsePairs=worse,deltaPP=round(100*(w2-w1)/n,3),paired95lo=round(vals[100],2),paired95hi=round(vals[3899],2),skillsBefore=';'.join(f'{k}={ua[k]}'for k in sorted(sa)),skillsAfter=';'.join(f'{k}={ub[k]}'for k in sorted(sb)),anySkillBefore=sum(any(k.startswith('V2-')and v for k,v in x['uses'].items())for x,y in pairs),anySkillAfter=sum(any(k.startswith('V2-')and v for k,v in y['uses'].items())for x,y in pairs),rejectedBefore=sum(x['rejected']for x,y in pairs),rejectedAfter=sum(y['rejected']for x,y in pairs),totalQBefore=sum(x['questions']for x,y in pairs),totalQAfter=sum(y['questions']for x,y in pairs),sameWinOutcome=sum(x['outcome']==y['outcome']for x,y in pairs))
 for k in ['roleDamage','roleDamageTaken','roleHPRecoveredOnAction','roleMPRecoveredOnAction','roleMpSpent','roleControls','coverEvents','partyHpPct','partyMpPct','alive','itemsUsed']:
  out[k+'MeanBefore']=round(st.mean(x[k]for x,y in pairs),3);out[k+'MeanAfter']=round(st.mean(y[k]for x,y in pairs),3)
 return out
out=[]
a=load('holdout-role.jsonl');b=load('holdout-standard.jsonl')
for j in sorted({r['job']for r in a}):out.append(pair_summary([r for r in a if r['job']==j],[r for r in b if r['job']==j],'role-to-standard'))
a=load('role-all.jsonl');b=load('postfix-merchant.jsonl')
for j in ['merchant','bard']:out.append(pair_summary([r for r in a if r['job']==j],[r for r in b if r['job']==j],'active-to-PR950-isolated'))
with open(p/'cross-policy-postfix.csv','w',newline='')as f:
 w=csv.DictWriter(f,out[0].keys());w.writeheader();w.writerows(out)
for r in out:print(r['comparison'],r['job'],r['winsBefore'],'->',r['winsAfter'],'n',r['n'],'pairedCI',r['paired95lo'],r['paired95hi'],'Q',r['totalQBefore'],r['totalQAfter'],'skills',r['anySkillBefore'],r['anySkillAfter'])
