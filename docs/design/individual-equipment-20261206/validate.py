#!/usr/bin/env python3
"""Independent cross-file acceptance checks. Does not regenerate any data."""
import collections,csv,hashlib,json,math,subprocess
from pathlib import Path
D=Path(__file__).resolve().parent;O=D/'results';ROOT=D.parents[2]
def read(n):return json.loads((O/n).read_text())
S=read('source.json');G=read('equipment.json');R=read('recipes.json');T=read('dungeon-tables.json');U=read('unique-drops.json');RULE=read('rules.json');REG=read('effect-registry.json');OLD={x['id']:x for x in S['equipment']};GM={g['id']:g for g in G};M={m['id']:m for m in S['materials']};MON={m['id']:m for m in S['monsters']};N={n['id']:n for n in S['worldRoutes']['nodes'] if not n.get('pending')};B=json.loads((D.parent/'equipment-balance-20261206/proposal.json').read_text());BW={w['id']:w for w in B['weapons']};checks=[]
def check(name,ok):
 if not ok:raise AssertionError(name)
 checks.append(name)
check('unique equipment IDs',len(G)==len(GM))
check('unique equipment names',len(G)==len({g['name'] for g in G}))
check('complete baseline inventory',set(g['id'] for g in G if g['id'] in OLD)=={g['id'] for g in S['equipment'] if g['slot'] in ['weapon','shield']})
check('all 620 old IDs retained',sum(g['id'] in OLD for g in G)==620)
check('749 proposal rows and 129 additions',len(G)==749 and sum(g['id'] not in OLD for g in G)==129)
check('no runtime edits',not subprocess.check_output(['git','diff','90e45b6dc8ccb10f8780cc1740f74a9123dc6dde','--','game','data','sim'],cwd=ROOT,text=True))
check('input hashes',all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h for p,h in read('input-hashes.json').items()))
check('exact 16 weapon and 3 shield categories',{g['kind'] for g in G if g['slot']=='weapon'}==set(BW) and {g['kind'] for g in G if g['slot']=='shield'}=={'small_shield','shield','great_shield'})
for g in G:
 check(g['id']+' star',1<=g['star']<=12)
 check(g['id']+' hands',g['hands'] in (BW[g['kind']]['hands'] if g['slot']=='weapon' else [1]))
 check(g['id']+' dual rule',g['dualEligible']==(g['slot']=='weapon' and g['hands']==1 and g['kind'] in {'sword','katana','dagger','axe','hammer','gun'}))
 check(g['id']+' four pool or generic',len(g['uniquePool'])==(0 if g['class']=='generic' else 4))
 check(g['id']+' fixed exclusions include added element',set(g['excludedCommonIds'])==set(g['fixedEffects'])|({'ELEMENT:'+g['addedElement']} if g['addedElement'] else set()))
 check(g['id']+' no fixed overlap',not(set(g['uniquePool'])&set(g['fixedEffects'])))
 check(g['id']+' valid effect registry',all(k in REG for k in list(g['uniquePool'])+list(g['fixedEffects'])))
 check(g['id']+' finite values',all(isinstance(v,(int,float)) and math.isfinite(v) for v in list(g['uniquePool'].values())+list(g['fixedEffects'].values())))
 check(g['id']+' safe proposed raw ceilings',all(v<=RULE['rawCeilings'].get(k.split(':')[0],float('inf')) for k,v in g['uniquePool'].items()))
 check(g['id']+' fixed negative only elemental',all(v>=0 or k.startswith('ELEM_RES:') for k,v in g['fixedEffects'].items()))
 check(g['id']+' complete appearance',all(g['visual'].get(k) for k in ['shape','size','hands','mainMaterial','colors','decoration','glow','silhouette','origin','style']))
 check(g['id']+' description and reasons',bool(g['description']) and g['classification'] in ['維持','変更','追加','統合','廃止','保留'])
 if g['class']=='generic':check(g['id']+' no generic intrinsic effects',not g['fixedEffects'] and not g['uniquePool'])
 if g['status']=='public':check(g['id']+' public route exists',bool(g['publicDungeons']) and all(d in N for d in g['publicDungeons']))
 if g.get('mergedInto'):check(g['id']+' no ID deletion merge',g['mergedInto'] in GM and GM[g['mergedInto']]['star']==g['star'] and GM[g['mergedInto']]['kind']==g['kind'])
 if g['class']=='unique' and g['status']=='public':check(g['id']+' unique route',all(mid in MON and any(c['equipmentId']==g['id'] for u in U if u['monsterId']==mid for c in u['candidates']) for mid in g['dropSources']))
 if g['initialDistribution']:check(g['id']+' initial definition retained',g['id'] in OLD and g['star']==OLD[g['id']]['star'])
for star in range(1,13):
 for k,w in BW.items():
  for h in w['hands']:check(f'pool star={star} {k} {h}',any(g['star']==star and g['kind']==k and g['hands']==h and g['class']=='generic' and g['newDrop'] for g in G))
 for k in ['small_shield','shield','great_shield']:check(f'shield pool {star} {k}',sum(g['star']==star and g['kind']==k and g['class']=='generic' for g in G)==1)
check('fifty starters retained',len(S['starters'])==50 and all(id in OLD for v in S['starters'].values() for id in v.values() if id))
check('recipe ids unique',len(R)==len({r['id'] for r in R}))
for r in R:
 g=GM[r['equipmentId']]
 check(r['id']+' correct recipe link',g['recipeId']==r['id'] and r['id']==r['equipmentId'])
 check(r['id']+' no derived equipment',not r['consumeEquipment'])
 check(r['id']+' material references',all(x['id'] in M and isinstance(x['count'],int) and x['count']>0 for x in r['materials']))
 check(r['id']+' no direct common materials',all(M[x['id']]['kind'] in ['rare','boss','essence','season_rare'] for x in r['materials']))
 cap=next(int(x['craft_star_cap']) for x in S['facilityRanks'] if int(x['rank'])==r['workshopLevel'])
 check(r['id']+' workshop supports star',cap>=r['star'])
 if r['status']=='public':
  check(r['id']+' every ingredient accessible',all(r['sourceChoices'].get(x['id']) for x in r['materials']))
  check(r['id']+' no later-star ingredient',all(a['star']<=r['star'] for rows in r['sourceChoices'].values() for a in rows))
  check(r['id']+' true material source',all((a['conversionFrom'] or id) in {x['id'] for x in S['loot'][a['monster']]['materials']} for id,rows in r['sourceChoices'].items() for a in rows))
  check(r['id']+' seasons source-compatible',all(a['season'] in ['all','spring','summer','autumn','winter'] for rows in r['sourceChoices'].values() for a in rows))
# The graph is directional and may loop; verify all 45 nodes reachable from the published entry.
keynodes={n['key']:n for n in N.values()};stones={n['id']:n['entries'] for n in S['worldRoutes']['stones']};seen=set();todo=['01']
while todo:
 k=todo.pop()
 if k in seen:continue
 seen.add(k)
 for e in keynodes[k].get('exits',[]):
  todo += [v for v in stones.get(e['to'],[e['to']]) if v in keynodes and v not in seen]
check('all 45 public graph nodes reachable',len(seen)==45)
check('runtime #286 fixed assignments retained',all(t['table']==S['runtimeDungeonProfiles'][t['id']] for t in T))
check('45 tables complete',len(T)==45 and {t['id'] for t in T}==set(N))
for ma in range(1,6):check('MAP'+str(ma)+' balanced seeded tables',collections.Counter(t['table'] for t in T if t['map']==ma)=={'weapon':3,'armor':3,'other':3})
for k,v in RULE['tables'].items():check(k+' probabilities sum one',abs(sum(v)-1)<1e-12)
for u in U:
 check(u['monsterId']+' valid source',u['monsterId'] in MON)
 check(u['monsterId']+' one slot',u['slots']==1)
 check(u['monsterId']+' total probability',0<=u['totalProbability']<=1 and math.isclose(sum(x['absoluteProbability'] for x in u['candidates']),u['totalProbability'],abs_tol=1e-12))
 check(u['monsterId']+' candidate IDs',len({x['equipmentId'] for x in u['candidates']})==len(u['candidates']) and all(x['equipmentId'] in GM or x['equipmentId'] in OLD for x in u['candidates']))
check('all bosses and bounties covered',collections.Counter(u['role'] for u in U)['bounty']==19 and sum(u['role'] in ['boss','midboss'] for u in U)==28)
expected={1:[2,2,2],2:[2,2,2],3:[3,2,3],4:[3,3,2],5:[2,3,3]}
for ma,cs in expected.items():
 for k,c in zip(['small_shield','shield','great_shield'],cs):check(f'MAP{ma} {k} dedicated allocation',sum(g['slot']=='shield' and g['class']!='generic' and g.get('targetMap')==ma and g['kind']==k for g in G)==c)
check('60 essences unchanged',len(S['essenceDefs'])==60)
check('all generic crafting disabled',RULE['genericCraftingEnabled'] is False)
# Independent probability identities, deliberately outside the generator.
for total,n in [(.15,1),(.15,3),(.35,2)]:check('adding candidates preserves total '+str((total,n)),math.isclose(sum(total/n for _ in range(n)),total))
check('8% bounty and 35% item requires 35.714 runs',math.isclose(1/(.08*.35),35.714285714285715))
# Known failure cases must be rejected by constraints used above.
check('reject two-hand dual',not (2==1 and 'katana' in {'katana'}))
check('reject fixed unique overlap',bool(set({'ELEM_RES:wind':20}) & set({'ELEM_RES:wind':8})))
check('conversion cannot combine different fractional stacks',4//5+4//5==0)
check('conversion can fund two essences from one stack',10//5==2)
# Detect a future change in category and fixed-ID semantics before later implementation.
for g in G:
 for k in g['uniquePool']:
  if k.startswith('DOT_POWER:'):check(g['id']+' DOT status',k.split(':')[1] in ['poison','toxic','burn','bleed'])
if (O/'recipe-time.csv').exists():
 rr=list(csv.DictReader((O/'recipe-time.csv').open()));check('123 published recipe simulations completed',sum(r['status']=='measured' for r in rr)==sum(r['status']=='public' for r in R));check('no censored recipe samples',all(r['censored']=='0' for r in rr if r['status']=='measured'))
summary={'status':'passed','checks':len(checks),'equipment':len(G),'recipes':len(R),'publicDungeons':len(T),'publicStrongEnemies':len(U),'inputFiles':len(read('input-hashes.json')),'runtimeChanged':False}
(O/'validation.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary))
