import collections,json,pathlib,statistics as st,sys
# Use one subdirectory per original Actions artifact; the file names repeat.
paths=sorted(pathlib.Path(sys.argv[1]).rglob('late-probe.jsonl'))
expected={(s,a) for s in (5,7) for a in (6832301,6832302)}
files={}
result=[]
for p in paths:
 rows=[json.loads(l) for l in p.read_text().splitlines() if l.strip()]
 keys={(r['star'],r['salt']) for r in rows}
 assert len(keys)==1, (p,keys)
 assert all(r['kind'] in ('coverage','pair') for r in rows)
 star,salt=key=keys.pop()
 assert key in expected and key not in files
 files[key]=p.parent.name
 unique=set(); covers={}; count=collections.Counter()
 for r in rows:
  assert r['accuracy']==80
  if r['kind']=='coverage':
   assert r['site'] not in covers
   covers[r['site']]=r['eligible']
   continue
  assert r['lane']=='late-cause' and r['policy']=='normal' and r['kind']=='pair'
  k=tuple(r[i] for i in ('site','stage','profile','composition','partySeed','seed'))
  assert k not in unique
  unique.add(k);count[r['site']]+=1
  result.append(r)
 assert all(count[k]==v for k,v in covers.items()) and not(count.keys()-covers.keys())
assert expected==files.keys(), ('missing strata', sorted(expected-files.keys()))

def avg(v):
 return round(st.fmean(v),3) if v else None
out={'accuracy':80,'noStudyDiary':True, 'engine':'335c096d2c8042a4ac9e0800690fe3409f5b3bae',
     'workflow':49777236724,'fullCoverage':True,
     'artifacts':{f'{star}-{salt}':files[star,salt] for star,salt in sorted(files)},
     'strata':{}}
for star in sorted({r['star'] for r in result}):
 arms=collections.defaultdict(list); routes=[r['current'] for r in result if r['star']==star]
 for q in routes:
  for f in q['attrition']:
   assert set(f['comparisons'])=={'hp','mp','all','focus','defend','combined'}
   arms[f['role']].append(f)
 dd={'expeditions':len(routes),'clear':sum(q['traversed'] for q in routes),'wipe':sum(q['wiped'] for q in routes),
     'byRole':{}}
 for role,fs in sorted(arms.items()):
  opts=['actual','hp','mp','all','focus','defend','combined']
  box={'n':len(fs),'avgOpeningHPpct':avg([100*f['entry']['hp']/f['entry']['hpMax'] for f in fs]),
           'avgOpeningMPpct':avg([100*f['entry']['mp']/f['entry']['mpMax'] for f in fs]),'arms':{}}
  for opt in opts:
   xs=[f['actual'] if opt=='actual' else f['comparisons'][opt] for f in fs]
   box['arms'][opt]={'wins':sum(x['outcome']=='win' for x in xs),'losses':sum(x['outcome']=='loss' for x in xs),
       'unresolved':sum(x['outcome'] not in ('win','loss') for x in xs),
       'lossToWin':sum(x['outcome']=='win' and f['actual']['outcome']=='loss' for f,x in zip(fs,xs)),
       'winToLoss':sum(x['outcome']=='loss' and f['actual']['outcome']=='win' for f,x in zip(fs,xs)),
       'questionsMean':avg([x['questions'] for x in xs]),
       'openingPreInputHPpctMean':avg([x['beforeFirstInputHpLostPct'] for x in xs if x.get('beforeFirstInputHpLostPct') is not None]),
       'casesGuardPolicyChanged':sum(x.get('warningGuardReplacements',0)>0 for x in xs),
       'guardPolicyReplacementActions':sum(x.get('warningGuardReplacements',0) for x in xs)}
  dd['byRole'][role]=box
 out['strata'][str(star)]=dd
print(json.dumps(out,indent=2))
