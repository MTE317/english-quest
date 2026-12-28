"""Aggregate completed JSONL records (field/route/arena), Wilson intervals & P90.
Use e.g. python .../summarize-combat.py path/*.jsonl > combat-summary.json
A partial file is marked partial by the job status ledger, not interpreted as complete."""
import sys,json,collections,math,statistics,os,gzip
def read(path):
 rows=[]
 with (gzip.open(path,'rt',encoding='utf-8') if path.endswith('.gz') else open(path,encoding='utf-8')) as f:
  for line in f:
   if not line.endswith('\n'):continue
   rows.append(json.loads(line))
 return rows
def p(arr,q):
 if not arr:return None
 arr=sorted(arr);return arr[math.ceil(len(arr)*q)-1] if q>0 else arr[0]
def ci(x,n):
 if not n:return None
 z=1.959964;t=x/n;d=1+z*z/n;c=(t+z*z/(2*n))/d;h=z*math.sqrt(t*(1-t)/n+z*z/(4*n*n))/d
 return [round(max(0,c-h)*100,2),round(min(1,c+h)*100,2)]
def group(rows,keys):
 by=collections.defaultdict(list)
 for r in rows:by[tuple(r.get(k) for k in keys)].append(r)
 result=[]
 for key,a in sorted(by.items(),key=lambda e:str(e[0])):
  n=len(a);w=sum(r["outcome"] in ("win","clear") for r in a);time=sum(r["outcome"]=="timeout" for r in a);failed=sum(r["outcome"]=="loss" for r in a)
  qs=[r['q'] for r in a];wins=[r['q'] for r in a if r['outcome'] in ('win','clear')]
  summary={'n':n,'wins':w,'losses':failed,'timeouts':time,'other':n-w-time-failed,'win_pct':round(100*w/n,2),'win_ci':ci(w,n),'qMean':round(sum(qs)/n,1),'qMedian':statistics.median(qs),'qP90':p(qs,.9),'winQMedian':statistics.median(wins) if wins else None,'sites':len(set(r['site'] for r in a))}
  for field in ('hp','mp','ko','items','blocked','knockouts','enemyActions','incapacitations','hpSpent','mpSpent','initialDamagePct','grossG','netG','loot','battles','rounds','dealt','received','hpRecovered','mpRecovered','evaded'):
   nums=[r[field] for r in a if r.get(field) is not None]
   if nums:summary[field+'Mean']=round(statistics.mean(nums),2)
  for field in ('tauntUses','tauntNew'):
   summary[field]=sum(r.get(field,0) for r in a)
  result.append(dict(zip(keys,key),**summary))
 return result
d={}
for path in sys.argv[1:]:
 a=read(path); name=os.path.basename(path).split('.')[0]
 d[name]={'n':len(a),'stars':sorted({r['star'] for r in a}),'byStar':group(a,['star','stage','gap','acc','jobs','role']),'bySite':group(a,['star','site','stage','gap','acc','jobs','role'])}
if 'taunt-current' in d and 'taunt-previous' in d:
 path={os.path.basename(p).split('.')[0]:p for p in sys.argv[1:]}
 a=read(path['taunt-current']);b=read(path['taunt-previous'])
 key=lambda x:(x['site'],x['role'],x['seed'],x['acc'],x['stage'],x['gap'],x['jobs'])
 bd={key(x):x for x in b};pairs=[(x,bd[key(x)]) for x in a if key(x) in bd]
 d['taunt-pairs']={'n':len(pairs),'currentWins':sum(x['outcome']=='win' for x,y in pairs),'priorWins':sum(y['outcome']=='win' for x,y in pairs),'improved':sum(x['outcome']=='win' and y['outcome']=='loss' for x,y in pairs),'regressed':sum(x['outcome']=='loss' and y['outcome']=='win' for x,y in pairs),'currentUses':sum(x['tauntUses'] for x,y in pairs),'priorUses':sum(y['tauntUses'] for x,y in pairs),'currentEntered':sum(x['tauntNew'] for x,y in pairs),'priorEntered':sum(y['tauntNew'] for x,y in pairs),'currentQ':sum(x['q'] for x,y in pairs),'priorQ':sum(y['q'] for x,y in pairs)}

paths={os.path.basename(p).split('.')[0]:p for p in sys.argv[1:]}
def paired(left,right,keyFields,keep=lambda x:True):
 if left not in paths or right not in paths:return None
 key=lambda r:tuple(r.get(k) for k in keyFields)
 a=[x for x in read(paths[left]) if keep(x)]; b={key(x):x for x in read(paths[right]) if keep(x)}
 pairs=[(x,b[key(x)]) for x in a if key(x) in b]
 win=lambda x:x["outcome"] in ("win","clear")
 def stats(p):
  return {'n':len(p),'leftWins':sum(win(x) for x,y in p),'rightWins':sum(win(y) for x,y in p),'improved':sum(not win(x) and win(y) for x,y in p),'regressed':sum(win(x) and not win(y) for x,y in p),'qLeft':sum(x['q'] for x,y in p),'qRight':sum(y['q'] for x,y in p),'itemsLeft':sum(x.get('items',0) for x,y in p),'itemsRight':sum(y.get('items',0) for x,y in p)}
 return {'all':stats(pairs),'star':{s:stats([(x,y) for x,y in pairs if x['star']==s]) for s in sorted({x['star'] for x,y in pairs})}}
standardKeys=['site','role','seed','acc','stage','gap','jobs','lv']
d['explicit-taunt-policy-pairs']=paired('taunt-standard-policy','taunt-current',standardKeys,lambda x:x['role'] in ('boss','midboss'))
d['recovery-pairs']=paired('recovery-base','recovery-modern',standardKeys)
d['selective-taunt-policy-pairs']=paired('taunt-standard-policy','taunt-selective-policy',standardKeys,lambda x:x['role'] in ('boss','midboss'))
d['selective-taunt-holdout-pairs']=paired('taunt-holdout-standard','taunt-holdout-selective',standardKeys)
d['auto-bounty-policy-pairs']=paired('route-s2','route-s2-auto-bounty',standardKeys)
d['auto-bounty-answer-sensitivity']=paired('route-s2-auto-bounty','route-s2-auto-bounty-80-late',[k for k in standardKeys if k!='acc'])
d['late-stronger-gear-pairs']=paired('route-s2','route-s3-late',[k for k in standardKeys if k!='stage'])
print(json.dumps(d,ensure_ascii=False,indent=2))
