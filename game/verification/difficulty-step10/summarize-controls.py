"""Join exact controlled native observations to every public skill, including missing use."""
import argparse, collections as c, csv,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('artifacts',type=Path);p.add_argument('out',type=Path);p.add_argument('runtime')
a=p.parse_args()
expected={f'eq10-role-{case}-{i}' for case in ('group','boss') for i in range(5)}
observed={f.name for f in a.artifacts.iterdir() if f.is_dir()}
assert observed==expected,(expected-observed,observed-expected)
read=lambda path:json.loads(path.read_text())
inv=read(a.artifacts/sorted(expected)[0]/'inventory.json')
assert inv['summary']['commit']==a.runtime and len(inv['rows'])==849
jobs={j['id']:j for j in inv['jobs']}; skills={v['id']:v for v in inv['rows']}
role={}
for f in sorted(expected):
 d=read(a.artifacts/f/'role.json')
 assert d['runtime']==a.runtime and d['seeds']==3 and d['accuracy']==.8
 assert read(a.artifacts/f/'inventory.json')['rows']==inv['rows']
 for x in d['fixture']:
  key=(x['job'],x['case'])
  assert key not in role,key
  role[key]=x
assert set(role)=={(j,scene) for j in jobs for scene in ('group','boss')}
a.out.mkdir(parents=True,exist_ok=True)
def emit(name,data):
 with (a.out/name).open('w',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(data[0]),lineterminator='\n');w.writeheader();w.writerows(data)
counts=c.defaultdict(c.Counter)
metrics=('win','unfinished','q','rounds','roleDamage','roleHealing','damageTaken','roleMp','roleControls','roleCover','enemyActions','enemyLeft','alive','slotTurns','rejected')
rout=[]
for (j,case),r in sorted(role.items()):
 chosen=set(r['loadout']['actions'])|set(r['loadout']['passives'])
 if r['loadout'].get('ultimate'):chosen.add(r['loadout']['ultimate'])
 for id in chosen:counts[id]['loadout_'+case]+=1
 for id,n in r['uses'].items():
  if id in skills:counts[id]['used_'+case]+=n
 for id,n in r['legal'].items():
  if id in skills:counts[id]['legal_'+case]+=n
 out=dict(job=j,role=jobs[j]['role'],temple=jobs[j]['temple'],startWeapon=jobs[j]['startWeapon'],case=case,reference=r['ref'],
          pairedGains=r['paired']['gainedWins'],pairedLosses=r['paired']['lostWins'],pairedQuestionDelta=r['paired']['delta'])
 for k in metrics:
  out[k]=r[k]
  out['ref_'+k]=r['comparison'].get(k,'')
 rout.append(out)
emit('job-roles.csv',rout)
out=[]
for id,x in skills.items():
 z=counts[id]; e=x['effect']
 # Passives can be equipped without appearing in the action counter.
 phase=('action-observed' if z['used_group']+z['used_boss'] else
        'passive-equipped-not-traced' if x['type']=='passive' and z['loadout_group']+z['loadout_boss'] else
        'legal-not-selected' if z['legal_group']+z['legal_boss'] else
        'equipped-not-observed' if z['loadout_group']+z['loadout_boss'] else 'catalog-only')
 row=dict(job=x['job'],id=id,name=x['name'],type=x['type'],kind=x['kind'],capacity=x['capacity'],
          ap='|'.join(map(str,x['ap'])),mp='|'.join(map(str,x['mp'])),maxLevel=x['levels'],
          elements=str(e.get('element','')),weapons='|'.join(e.get('weapons',[])),target=e.get('tgt',''),
          rules='|'.join(sorted((e.get('rules') or {}).keys())),evidence=phase,description=e.get('description',''))
 row.update({k:z[k] for k in ('loadout_group','loadout_boss','legal_group','legal_boss','used_group','used_boss')})
 out.append(row)
emit('skill-evidence.csv',out)
print(c.Counter(r['evidence'] for r in out))
print(dict(groupWins=sum(r['win'] for r in rout if r['case']=='group'),bossWins=sum(r['win'] for r in rout if r['case']=='boss')))
