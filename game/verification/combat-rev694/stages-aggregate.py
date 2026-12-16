import collections,csv,json,pathlib,sys
source=pathlib.Path(sys.argv[1]); output=pathlib.Path(sys.argv[2]); output.mkdir(exist_ok=True)
requested_shards=tuple(map(int,sys.argv[3].split(','))) if len(sys.argv)>3 else tuple(range(24))
if not requested_shards or len(set(requested_shards))!=len(requested_shards) or not all(0<=s<24 for s in requested_shards):
 raise ValueError('provide unique zero-based shard indices (0–23)')
full_scope=set(requested_shards)==set(range(24))
rows=collections.defaultdict(dict); coverage=collections.defaultdict(set)
keys='salt id star grade stage accuracy profile composition partySeed fixture'.split()
def is_common_natural(key, arms):
 return (len(arms)==4 and not key[-1]
         and len({(a['dungeonId'],a['floor'],tuple(a['formation'])) for a in arms.values()})==1)

def audit_target(row):
 # Correct old raw artifacts without re-running the historical engines.
 if (row['grade']!='arena' and row['role']=='boss' and row['star']<=3
     and row['stage'] in ('S1','S2')):
  return {'S1':.30,'S2':.70}[row['stage']]
 return row['target']

metrics='n wins losses timeouts other questions rounds hpSpent mpSpent itemsUsed knockouts endingKnockouts incapacitations enemyActions'.split()
revs=['pre','concept','fix','live']
salts=('seedA','seedB')
indexed={}
for f in sorted(source.rglob('stage-*.jsonl')):
 _,rev,salt,shard=f.stem.split('-')
 key=(rev,salt,int(shard))
 if key in indexed:
  raise ValueError(f'duplicate artifact {key}')
 indexed[key]=f
expected={(rev,salt,shard) for rev in revs for salt in salts for shard in requested_shards}
if indexed.keys()!=expected:
 raise ValueError(f'missing slices: {sorted(expected-indexed.keys())}; unexpected: {sorted(indexed.keys()-expected)}')
identities=collections.defaultdict(set)
with (output/'cells.jsonl').open('w') as dump:
 for (rev,salt,shard),f in indexed.items():
  with f.open() as stream:
   for line in stream:
    r=json.loads(line)
    r['target']=audit_target(r)
    r['salt']=salt
    if r['n']!=sum(r[m] for m in ('wins','losses','timeouts','other')):
     raise ValueError(f'{f} contains an inconsistent battle count')
    by_rev=rows[tuple(r[k] for k in keys)]
    if rev in by_rev:
     raise ValueError(f'{f} repeats a condition: {r["id"]}')
    by_rev[rev]=r
    coverage[rev].add(r['id'])
    identities[rev,salt,shard].add(r['id'])
    dump.write(json.dumps(dict(revision=rev,**r),separators=(',',':'))+'\n')
for shard in requested_shards:
 reference=identities['live','seedA',shard]
 if not reference or any(identities[rev,salt,shard]!=reference for rev in revs for salt in salts):
  raise ValueError(f'shard {shard} lacks an equal set of enemy identities across all slices')

assert set(coverage)==set(revs) and (not full_scope or all(len(v)==245 for v in coverage.values())), {k:len(v) for k,v in coverage.items()}
assert all(coverage[r]==coverage['live'] for r in revs)
groups=collections.defaultdict(collections.Counter)
for key, arms in rows.items():
 comparable=is_common_natural(key,arms)
 for rev,r in arms.items():
  cohorts=['context']+(['common-natural'] if comparable else [])
  for cohort in cohorts:
   k=tuple(r[n] for n in ['star','grade','stage','accuracy','composition','fixture'])
   groups[(cohort,rev,*k)].update({m:r[m] for m in metrics})
with (output/'comparison.csv').open('w') as f:
 w=csv.writer(f);w.writerow(['cohort','revision','star','grade','stage','accuracy','composition','fixture',*metrics])
 for key,t in sorted(groups.items()):w.writerow([*key,*[t[m] for m in metrics]])
meta={'fullScope':full_scope,'shards':list(requested_shards),'completeSlices':len(indexed),'enemies':{k:len(v) for k,v in coverage.items()},'distinctCells':len(rows),'commonNaturalCells':sum(is_common_natural(k,a) for k,a in rows.items()),'countedBattleArms':sum(r['n'] for a in rows.values() for r in a.values())}
(output/'coverage.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta))
