import csv,collections,json,math
import pathlib, sys
out = pathlib.Path(sys.argv[1])
def wilson(k,n):
 z=1.95996398454; h=z*z
 m=(k/n+h/(2*n))/(1+h/n); d=z*math.sqrt(k/n*(1-k/n)/n+h/(4*n*n))/(1+h/n)
 return [round(100*max(0,m-d),2),round(100*min(1,m+d),2)]
groups=collections.defaultdict(collections.Counter); target=collections.defaultdict(set)
metrics='n wins losses timeouts other questions rounds hpSpent mpSpent itemsUsed knockouts endingKnockouts incapacitations enemyActions'.split()
with (out / 'cells.jsonl').open() as f:
 for l in f:
  r=json.loads(l); g=tuple(r[k] for k in ('star','grade','stage','accuracy'))
  groups[g,r['revision']].update({k:r[k] for k in metrics})
  if r['target'] is not None: target[g].add(r['target'])
revs=['pre','concept','fix','live']
with (out / 'standalone-245-summary.csv').open('w') as f:
 w=csv.writer(f,lineterminator='\n');w.writerow(['star','enemy_grade','equipment_stage','accuracy','trials_per_revision','wins_pre','wins_concept','wins_fix','wins_live','live_win_pct','target_pct','live_delta_pp','live_wilson_low_pct','live_wilson_high_pct','live_mean_rounds','live_mean_questions','live_mean_hp_spent','live_mean_mp_spent','live_mean_knockouts','live_mean_items','live_mean_incapacitations','live_mean_enemy_actions'])
 for g in sorted({g for g,v in groups}):
  t=[groups[g,v] for v in revs]; n=t[3]['n']; assert all(x['n']==n for x in t)
  k=t[3]['wins']; expected=next(iter(target[g])) if len(target[g])==1 else None
  w.writerow([*g,n,*[x['wins'] for x in t],round(100*k/n,2),expected*100 if expected is not None else '',round(100*(k/n-expected),2) if expected is not None else '',*wilson(k,n),*[round(t[3][m]/n,2) for m in ('rounds','questions','hpSpent','mpSpent','knockouts','itemsUsed','incapacitations','enemyActions')]])
