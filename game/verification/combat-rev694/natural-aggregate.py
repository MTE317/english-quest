import collections,csv,gzip,json,pathlib,statistics,sys
prefix=pathlib.Path(sys.argv[1])
base=list(csv.DictReader(open(sys.argv[2]))) if len(sys.argv)>2 else []
cols='artifact revision commit profile accuracy seedIndex campaignSeed battles trips wins wipes questions star7FirstBattle clearedGoals firstArenaAttemptWorldBattle firstArenaWinWorldBattle firstArenaNewJobs firstArenaQuestionsThroughWin arenaAttempts arenaWins unlockedJobs'.split()
revs={'concepts':'ce83623c714f50b9753e4612d52a9a26f5b64a04','reactions':'63d2dead7d8f3ef5998a0e58d81cff6d65549598','support':'335c096d2c8042a4ac9e0800690fe3409f5b3bae'}
key=lambda r:tuple(r[q] for q in ('revision','profile','accuracy','seedIndex'))
seen={key(x) for x in base}
append=[]
for p in sorted(prefix.glob('*/*.json.gz')):
 a=p.parent.name; rev,pr,acc,start=p.name.removesuffix('.json.gz').split('-')
 with gzip.open(p,'rt') as f:d=json.load(f)
 assert d['commit']==revs[rev] and d['limit']==300
 v=d['results'][pr];assert v['rate']==int(acc)/100 and len(v['runs'])==3
 for r in v['runs']:
  x=r['eq683'];assert x['arm']=='current' and r['final']['diaryDraws']==0
  arena=x['arena']; first=[b for b in arena if b['tier']==1]; win=next(((i,b) for i,b in enumerate(first) if b['outcome']=='win' and b['newJobs']>0),None)
  row=[a,rev,d['commit'],pr,acc,r['seedIndex'],r['campaignSeed'],r['battles'],r['trips'],r['wins'],r['wipes'],r['asked'],r['firstByStar'].get('7',{}).get('battle',''),r['halt']=='branch goals cleared',first[0]['battle'] if first else '',win[1]['battle'] if win else '',win[1]['newJobs'] if win else '',sum(b['questions'] for b in first[:win[0]+1]) if win else '',len(arena),sum(b['outcome']=='win' for b in arena),x['final']['unlocked']]
  q=dict(zip(cols,map(str,row),strict=True)); assert key(q) not in seen;seen.add(key(q));append.append(q)
w=csv.DictWriter(sys.stdout,fieldnames=cols,lineterminator='\n')
w.writeheader();w.writerows(base+append)
matched=collections.defaultdict(dict)
for r in base+append:
 matched[r['profile'],r['accuracy'],r['seedIndex']][r['revision']]=r
for k,x in matched.items():assert len({r['campaignSeed'] for r in x.values()})==1
for pr in ('beginner','standard','expert'):
 for rev in revs:
  chosen=[r[rev] for k,r in matched.items() if k[0]==pr and k[1]=='80' and int(k[2])>=700 and len(r)==3]
  def values(n):return [int(r[n]) for r in chosen if r[n]]
  print(pr,rev,len(chosen),len(values('star7FirstBattle')),statistics.median(values('star7FirstBattle')) if values('star7FirstBattle') else None,sum(q['clearedGoals']=='True' for q in chosen),sum(values('wipes')),values('firstArenaWinWorldBattle'),sum(values('questions')),file=sys.stderr)
