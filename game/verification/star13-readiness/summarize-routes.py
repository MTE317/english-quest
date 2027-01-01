import collections as C, csv, glob, json, pathlib, statistics as S, sys
base=pathlib.Path(__import__('os').environ.get('STEP3_INPUT','/tmp/eq-step3'))
# Run from repository root. Optional positional output directory.
profiles=['light','standard','full','status','reviveHeavy','mpHeavy']
names={n['id']:n['name'] for p in glob.glob('data/world_map*.json') for n in json.load(open(p))['nodes']}
enemies={r['id']:r['name'] for p in ('data/monsters.csv','data/map1_monsters.csv') for r in csv.DictReader(open(p,encoding='utf-8-sig'))}
enemies.update({k:v['name'] for k,v in json.load(open('data/world_enemy_redesign.json'))['enemies'].items()})
def scan(value):
 if isinstance(value,dict):
  if 'id' in value and 'name' in value and isinstance(value['id'],str):enemies[value['id']]=value['name']
  for v in value.values():scan(v)
 elif isinstance(value,list):
  for v in value:scan(v)
scan(json.load(open('data/world_star1_encounters.json')))
unique={}
for p in sorted(base.glob('core-*.jsonl')):
 for l in open(p):
  r=json.loads(l);k=(r['site'],r['profile'],r['trial'])
  if k in unique:
   assert {k:v for k,v in unique[k].items() if k!='provenance'}=={k:v for k,v in r.items() if k!='provenance'},k
  else:unique[k]=r
core=list(unique.values())
side={p.stem:[json.loads(l) for l in open(p)] for p in base.glob('*.jsonl') if not p.stem.startswith('core-')}
categories=['hp','mp','cure','revive','other']
by={ (r['site'],r['profile']):r for r in core}
assert len(by)==len(core)
def names_for(b):return '|'.join(enemies.get(x,x) for x in b['enemies'])
def sums(d):return sum(d.values())
def row(r,kind):
 c=r['carry']; b=r['battles'][-1]; i=c['initial']; mp=list(i)[1]; hp=list(i)[0]; rv=list(i)[2]
 assert c['total']<=20 and c['remainingTotal']==sums(c['remaining']) and c['total']-c['remainingTotal']==sums(c['used'])
 assert all(i.get(k,0)-c['remaining'].get(k,0)==c['used'].get(k,0) for k in i)
 assert all(c['used'].get(k,0)==r['fieldUse'].get(k,0)+r['battleUse'].get(k,0) for k in i)
 return dict(kind=kind,star=r['star'],site=r['site'],name=names[r['site']],profile=r['profile'],level=r['startLevels'][0],quality=r['provenance']['quality'],stones=r['provenance']['stones'],recovery=r['provenance'].get('recovery','native'),outcome=r['outcome'],battles=r['routeBattles'],questions=r['questions'],correct=r['correct'],knockouts=r['boardKnockouts'],carry=c['total'],remaining=c['remainingTotal'],used=c['total']-c['remainingTotal'],**{f'used_{k}':c['counts'][k]-c['remainingCounts'][k] for k in categories},**{f'left_{k}':c['remainingCounts'][k] for k in categories},field_mp=r['fieldUse'].get(mp,0),battle_mp=r['battleUse'].get(mp,0),before_last_hp=b['carryBefore'].get(hp,0),before_last_mp=b['carryBefore'].get(mp,0),before_last_revive=b['carryBefore'].get(rv,0),last_role=b['role'],last_enemies=names_for(b),last_outcome=b['outcome'],last_knockouts=b['knockouts'],last_questions=b['questions'],last_pre_hp_pct=round(100*b['vitalsBefore']['hp']/b['vitalsBefore']['health'],1),last_pre_mp_pct=round(100*b['vitalsBefore']['mp']/b['vitalsBefore']['mana'],1),last_pre_ko=b['vitalsBefore']['down'],bounty_skipped=r['bounties'],fee=r['departure']['fee'],gold_delta=r['goldDelta'],initial_cost=r['supplies']['cost'],blocked=sum(b['blocked'] for b in r['battles']),kit_key=r['kitKey'],seed=r['seed'])
rows=[row(r,'core') for r in core]+[row(r,k) for k,rs in sorted(side.items()) for r in rs]
a=[r for r in rows if r['kind']=='core']
print('CORE',len(a),'SIDE',len(rows)-len(a),'BLOCKED',sum(r['blocked'] for r in rows))
for star in [1,2,3]:
 subset=[r for r in a if r['star']==star]
 print('STAR',star,len(subset),C.Counter(r['outcome'] for r in subset))
 for p in profiles:
  x=[r for r in subset if r['profile']==p]
  if not x:continue
  cleared=[r for r in x if r['outcome']=='clear']
  print(p,'clear',len(cleared),'/',len(x),'depleted',*[sum(r['left_'+k]==0 for r in x) for k in categories], 'mean used clears',round(S.mean(r['used'] for r in cleared),1) if cleared else '-', 'mean field MP',round(S.mean(r['field_mp'] for r in x),1),'Q',round(S.mean(r['questions'] for r in x),1))
 for site in sorted(set(r['site'] for r in subset)):
  x=[r for r in subset if r['site']==site]
  print(names[site],''.join(('○' if by[site,p]['outcome']=='clear' else '×') if (site,p) in by else '…' for p in profiles), [(r['profile'],r['last_enemies'],r['before_last_hp'],r['before_last_mp'],r['before_last_revive'],r['last_pre_mp_pct'],r['knockouts'],r['remaining'],r['questions']) for r in x if r['profile']=='standard'])
print('SIDE')
for r in rows:
 if r['kind']!='core':
  b=by.get((r['site'],r['profile']))
  print(r['kind'],r['name'],r['outcome'],r['remaining'],r['questions'],'base',b['outcome'] if b else '-',b['carry']['remainingTotal'] if b else '-','last',r['last_enemies'],r['last_pre_mp_pct'],r['last_knockouts'])
print('MISMATCH FORMATIONS')
for site in sorted(set(r['site'] for r in core)):
 rs=[r for r in core if r['site']==site]
 for r in rs:
  assert r['seed']==rs[0]['seed'] and r['kitKey']==rs[0]['kitKey']
  for b1,b2 in zip(rs[0]['battles'],r['battles']):
   if b1['enemies']!=b2['enemies']:print(site,rs[0]['profile'],r['profile'],b1['floor'],b1['enemies'],b2['enemies']);break
if len(sys.argv)>1:
 assert len(core)==144 and len(set(r['site'] for r in core))==24, 'Core matrix incomplete'
 assert all(sum(r['star']==star and r['profile']==p for r in core)==n for star,n in [(1,7),(2,7),(3,10)] for p in profiles)
 out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
 rows.sort(key=lambda r:(r['kind'],r['star'],r['site'],profiles.index(r['profile'])))
 with (out/'routes.csv').open('w',encoding='utf-8',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n");w.writeheader();w.writerows(rows)
 with (out/'routes.jsonl').open('w',encoding='utf-8') as f:
  for kind,rs in [('core',core),*sorted(side.items())]:
   for r in sorted(rs,key=lambda r:(r['star'],r['site'],profiles.index(r['profile']))):f.write(json.dumps(dict(case=kind,**r),ensure_ascii=False,separators=(',',':'))+'\n')
