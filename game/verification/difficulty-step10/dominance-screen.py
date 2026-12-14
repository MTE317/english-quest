"""Narrow static same-job attack screen; candidates need native replay, not a nerf."""
import argparse,collections as c,csv,itertools,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('inventory',type=Path);p.add_argument('output',type=Path)
a=p.parse_args(); d=json.loads(a.inventory.read_text()); cells=c.defaultdict(list)
ignore={'description','master','retuned','levels','m'}
def sig(effect):
 return json.dumps({k:v for k,v in effect.items() if k not in ignore},ensure_ascii=False,sort_keys=True,separators=(',',':'))
for r in d['rows']:
 e=r['effect']
 if r['kind']!='attack' or r['type']!='active' or not isinstance(e.get('m'),(int,float)):continue
 # Mutable resources, inferred text, conditional and embedded extra effects are
 # never presumed equivalent (even if damage labels and MP are identical).
 if any(e.get(k) for k in ('rules','additional','buff','prerequisites','st')):continue
 all_levels=[e]+[{**e,**step.get('effect',{})} for step in e['levels']]
 if any(sig(x)!=sig(e) for x in all_levels):continue
 grade=[x['m'] for x in all_levels]
 cells[(r['job'],sig(e),r['levels'])].append((r,grade))
rows=[]; inspected=sum(map(len,cells.values()))
for group in cells.values():
 for (a1,ma),(a2,mb) in itertools.permutations(group,2):
  ap=[*itertools.accumulate(a1['ap'])];bp=[*itertools.accumulate(a2['ap'])]
  cheap=a1['capacity']<=a2['capacity'] and all(x<=y for x,y in zip(ap,bp)) and all(x<=y for x,y in zip(a1['mp'],a2['mp']))
  strong=all(x>=y for x,y in zip(ma,mb))
  strict=ma!=mb or a1['mp']!=a2['mp'] or ap!=bp or a1['capacity']!=a2['capacity']
  if cheap and strong and strict:
   rows.append((a1['job'],a1['id'],a1['name'],a2['id'],a2['name'],ma[0],mb[0],a1['mp'][0],a2['mp'][0]))
with a.output.open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n'); w.writerow(['job','candidate','candidateName','comparison','comparisonName','candidateLv1Multiplier','comparisonLv1Multiplier','candidateLv1MP','comparisonLv1MP']);w.writerows(rows)
print({'eligibleSimpleAttacks':inspected,'strictDominanceScreen':len(rows)})
