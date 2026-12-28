#!/usr/bin/env python3
import csv,json,random,statistics as S,math
from collections import Counter,defaultdict
from pathlib import Path
R=Path(__file__).parent
jobs=['warrior_monk','apothecary','puppeteer','machinist']
db={}
for mode in ['original','niche']:
 for policy in ['role','standard']:
  x=[json.loads(s) for s in (R/f'{mode}-{policy}.jsonl').read_text().splitlines()]
  assert (R/f'{mode}-{policy}.exit').read_text().strip()=='0'
  assert len(x)==(288 if mode=='original' else 336),(mode,policy,len(x))
  y={(r['job'],r['site'],r['seed']):r for r in x};assert len(y)==len(x)
  assert all(r['outcome'] in ('win','lose') for r in x),Counter(r['outcome']for r in x)
  db[mode,policy]=y
def win(r):return int(r['outcome']=='win')
def ci(a,seed):
 rng=random.Random(seed);vs=defaultdict(list)
 for site,v in a:vs[site].append(v)
 vals=sorted(sum(sum(rng.choices(v,k=len(v)))for v in vs.values())/len(a)*100 for _ in range(4000))
 return round(vals[100],2),round(vals[3899],2)
out=[]
for policy in ['role','standard']:
 for job in jobs:
  modes={m:[r for k,r in db[m,policy].items() if k[0]==job]for m in ['original','niche']}
  for site in ['ALL',*sorted({r['site']for r in modes['original']})]:
   def pair(m):
    a=sorted((r for r in modes[m] if site=='ALL' or r['site']==site),key=lambda r:(r['site'],r['seed']))
    return [(r,db[m,policy][r['comparison'],r['site'],r['seed']])for r in a]
   o,n=pair('original'),pair('niche');assert len(o)==len(n)
   assert [(a['site'],a['seed']) for a,b in o]==[(a['site'],a['seed']) for a,b in n]
   outrow={'policy':policy,'job':job,'site':site,'n':len(n)}
   for tag,lst in [('original',o),('niche',n)]:
    outrow[f'{tag}Ref']=lst[0][0]['comparison']
    outrow[f'{tag}W']=sum(win(a)for a,b in lst);outrow[f'{tag}RefW']=sum(win(b)for a,b in lst)
    outrow[f'{tag}RelativePP']=round(S.mean(win(a)-win(b)for a,b in lst)*100,3)
    outrow[f'{tag}Paired95']=str(ci([(a['site'],win(a)-win(b))for a,b in lst],(policy,job,site,tag).__str__()))
   dif=[(a['site'],(win(c)-win(d))-(win(a)-win(b)))for (a,b),(c,d)in zip(o,n)]
   outrow['relativeImprovementPP']=round(S.mean(v for s,v in dif)*100,3)
   outrow['relativeImprovement95']=str(ci(dif,(policy,job,site).__str__()))
   outrow['directJobWinDeltaPP']=round(S.mean(win(c)-win(a)for(a,b),(c,d)in zip(o,n))*100,3)
   outrow['directJobWinDelta95']=str(ci([(a['site'],win(c)-win(a))for(a,b),(c,d)in zip(o,n)],f'{policy}/{job}/{site}/direct'))
   out.append(outrow)
with open(R/'niche-relative.csv','w',newline='')as f:
 w=csv.DictWriter(f,list(out[0]));w.writeheader();w.writerows(out)
for x in out:
 if x['site']=='ALL':print(x)
