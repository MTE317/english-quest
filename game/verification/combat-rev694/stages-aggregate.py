import collections,csv,json,pathlib,sys
source=pathlib.Path(sys.argv[1]); output=pathlib.Path(sys.argv[2]); output.mkdir(exist_ok=True)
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
with (output/'cells.jsonl').open('w') as dump:
 for f in source.glob('stage-*.jsonl'):
  rev, salt=f.name.split('-')[1:3]
  for line in f.open():
   r=json.loads(line); r['target']=audit_target(r); r['salt']=salt; coverage[rev].add(r['id']); rows[tuple(r[k] for k in keys)][rev]=r
   dump.write(json.dumps(dict(revision=rev,**r),separators=(',',':'))+'\n')
revs=['pre','concept','fix','live']
assert set(coverage)==set(revs) and all(len(v)==245 for v in coverage.values()), {k:len(v) for k,v in coverage.items()}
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
meta={'enemies':{k:len(v) for k,v in coverage.items()},'distinctCells':len(rows),'commonNaturalCells':sum(is_common_natural(k,a) for k,a in rows.items()),'countedBattleArms':sum(r['n'] for a in rows.values() for r in a.values())}
(output/'coverage.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta))
