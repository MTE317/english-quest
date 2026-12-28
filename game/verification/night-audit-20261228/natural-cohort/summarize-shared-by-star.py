"""Independent terminal shared discovery samples: first entry and total exposure per star.
Repeated visits to the same star are counted in that star's total exposure, never
as a continuous stage. Unreached stars and missing telemetry remain absent.
"""
import argparse,csv,json,statistics
from collections import defaultdict
from pathlib import Path
def read_csv(p):
 with p.open(newline='',encoding='utf-8') as f:return list(csv.DictReader(f))
def med(rows,key,parse=float):
 vals=[parse(r[key]) for r in rows if r.get(key) not in ('','None',None)]
 return (statistics.median(vals) if vals else None,len(vals))
def report(cohorts,stars):
 keep={r['series']:r for r in cohorts if r['policy'] in ('shared-discovery','shared-discovery+final-objective') and r['status'] in ('clear','battle-cap')}
 assert len({r['initial_seed'] for r in keep.values()})==len(keep)
 totals=defaultdict(int); clear_totals=defaultdict(int); groups=defaultdict(list)
 for r in keep.values():
  totals[float(r['accuracy'])]+=1
  if r['map20_clear']=='True':clear_totals[float(r['accuracy'])]+=1
 for r in stars:
  if r['series'] in keep:groups[float(r['accuracy']),int(r['star'])].append(r)
 entries=[]
 for a in sorted(totals,reverse=True):
  for star in range(1,13):
   rows=groups[a,star]
   clear=[r for r in rows if keep[r['series']]['map20_clear']=='True']
   d={'accuracy':a,'terminal_starts':totals[a],'map20_clears':clear_totals[a],'star':star,
      'entered_star_observed_n':len(rows),'entered_among_final_clear_n':len(clear)}
   for key in ['entry_level','first_trip','before_first_battles','before_first_questions','trips','battles','wins','questions','trip_questions_median','trip_questions_p90','actual_wipe_true','net_gold','gross_gold','gross_party_xp','gross_party_ap','implied_ap_spent','entry_party_ap','end_party_ap','drawn_gear','banked_gear','dismantled','paid_effect_gold']+[source+'_'+family for source in ['material_loot','material_spend','dismantle_materials','material_delta','end_material'] for family in ['enhancement_stones','jewels','equipment_stones','imprint_stones','star_luck']]:
    d[key+'_median'],d[key+'_observed_n']=med(rows,key)
   ret=[float(r['banked_gear'])/float(r['drawn_gear']) for r in rows if r['drawn_gear'] and float(r['drawn_gear'])>0 and r['banked_gear'] and int(r['drawn_gear_observed_trips'])==int(r['trips']) and int(r['banked_gear_observed_trips'])==int(r['trips'])]
   d['gear_retention_median']=statistics.median(ret) if ret else None;d['gear_retention_observed_n']=len(ret)
   d['before_first_questions_final_clear_median']=med(clear,'before_first_questions')[0]
   # Answer-only hypothetical exposure; excluding all RPG operation / breaks.
   if d['before_first_questions_median'] is not None:
    q=d['before_first_questions_median']
    d['first_entry_answer_only_hours_30sec']=q/120
    for mins in (30,60,90):d[f'first_entry_answer_only_days_{mins}min']=q*.5/mins
   else:
    d['first_entry_answer_only_hours_30sec']=None
    for mins in (30,60,90):d[f'first_entry_answer_only_days_{mins}min']=None
   entries.append(d)
 return entries
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('cohorts',type=Path);p.add_argument('by_star',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
 rows=report(read_csv(a.cohorts),read_csv(a.by_star))
 with a.output.open('w',newline='',encoding='utf-8') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
