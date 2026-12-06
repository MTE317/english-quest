#!/usr/bin/env python3
"""Analytical comparison only: no skill rotation, enemy AI, correct-answer or win-rate model."""
import collections,csv,itertools,json,math,random,statistics
from pathlib import Path
D=Path(__file__).resolve().parent;O=D/'results';ROOT=D.parents[2]
def read(p):return json.loads(Path(p).read_text())
def table(n,rs):
 with (O/n).open('w',newline='') as f:
  ks=list(dict.fromkeys(k for r in rs for k in r));w=csv.DictWriter(f,ks);w.writeheader();w.writerows({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()} for r in rs)
S=read(O/'source.json');G=read(O/'equipment.json');P=read(D.parent/'equipment-balance-20261206/proposal.json');J=read(D.parent/'dex-job-rebalance/proposal.json');W={w['id']:w for w in P['weapons']};TI={t['star']:t for t in S['equipmentTiers']};APT={x['job_id']:x for x in S['jobWeaponApt']};SHAPT={j:row for j,row in zip([x['id'] for x in S['jobs']],S['jobShieldApt'])} if isinstance(S['jobShieldApt'],list) else S['jobShieldApt']
# Source snapshot exports Map values; retrieve shield aptitudes keyed directly from authoritative file.
SHAPT=read(ROOT/'data/shields.json')['jobAptitudes'];A={'S':1.2,'A':1,'B':.85,'C':.7,'D':.55};R={r['id']:r for r in S['rarityTable']};caps=S['balance']['battle_formulas'];jobs={j['id']:j for j in J['jobs']};public=[g for g in G if g['status']=='public' and g['class']!='generic']

def rolls(g,rarity,seed,facility=1.,count=64,dexCommon=True):
 rng=random.Random(seed);out=[];pool=[dict(x) for x in S['candidates'][g['slot']]]
 if dexCommon:
  st=next((x for x in pool if x['id']=='STR'),None)
  if st:pool.append(dict(st,id='DEX',stat='DEX'))
 for _ in range(count):
  fx={};unique=g['class']!='generic'
  if unique:
   for k in rng.sample(list(g['uniquePool']),rng.randint(2,4)):
    fx[k]=g['uniquePool'][k]*(1 if k.split(':')[0] in ['ELEMENT','ENDURE'] else rng.uniform(.8,1.2)*facility)
   n=rng.randint(0,2)
  else:n=rng.randint(R[rarity]['effects'],R[rarity]['effects']+2)
  ps=[x for x in pool if x['id'] not in fx and x['id'] not in g['excludedCommonIds']]
  for _ in range(n):
   x=rng.choices(ps,[x['weight'] for x in ps])[0];ps=[r for r in ps if r['id']!=x['id']];k=x['id']
   v=1 if k.split(':')[0] in ['ELEMENT','ENDURE'] else rng.uniform(x['min'] if x['min']!=x['max'] else x['min']*.8,x['max'])*(TI[g['star']]['affixScale'] if x['scales'] else 1)*(1 if unique else R[rarity]['effectMul'])*facility
   fx[k]=v
  out.append(fx)
 return out

def scaled(g,raw,eh=0,enchant=1.5):
 out={};mul=(1.1 if eh>=10 else 1.05 if eh>=5 else 1)*(enchant if g['hands']==2 else 1)
 for k,v in raw.items():out[k]=v*(mul if k.split(':')[0] in P['enchant']['numericFamilies'] else 1)
 for k,v in g['fixedEffects'].items():out[k]=out.get(k,0)+v
 return out

def evaluate(g,raw,job,lv,rarity='unique',eh=0,base=1.6,enchant=1.5,shield=None,shieldRaw=None,dual=None,dualRaw=None,traitMode='removed',enemyDef=150,element='fire',advantage=False,shieldCut=0,armorStar=None):
 fx=scaled(g,raw,eh,enchant)
 for item,rf in [(shield,shieldRaw),(dual,dualRaw)]:
  if item:
   for k,v in scaled(item,rf or {},eh,enchant).items():fx[k]=fx.get(k,0)+v
 points=S['balance']['player']['grade_points'];b={}
 for st,gr in job['grades'].items():
  p=points[gr];b[st]=(70+p*30+(lv-1)*p*9 if st=='hp' else 12+p*6+(lv-1)*2 if st=='mp' else 8+p*6+(lv-1)*p*1.6)+fx.get(st.upper(),0)
 tier=TI[g['star']];rar=1.1 if g['class']=='craft' else 1 if g['class']=='unique' else R[rarity]['baseMul'];en=1+eh*.1
 # Three common medium armor pieces, independent of main-weapon rarity.
 armorTier=TI[armorStar or g['star']];b['def']+=armorTier['armorBase']*1.6*en;b['res']+=armorTier['armorBase']*1.6*en
 w=W[g['kind']];spdRate=w['spd'];sdef=0
 if shield:
  sk={'small_shield':'small','shield':'standard','great_shield':'large'}[shield['kind']];sq=1.1 if shield['class']=='craft' else R['legendary']['baseMul'] if shield['class']=='generic' else 1
  sdef=TI[shield['star']]['armorBase']*1.6/3*P['shield'][sk]['defFactor']*sq*en*A[SHAPT[job['id']][shield['kind']]];b['def']+=sdef;spdRate+=P['shield'][sk]['spd']
 b['spd']*=max(P['speed']['equipmentFloor'],min(P['speed']['equipmentCeiling'],1+spdRate))
 crit=min(caps['crit_cap'],.03+.15*b['luk']/(20+6*lv)+fx.get('CRT',0)/100+(w['crit'] if traitMode=='WORK3_retained' else 0))
 evade=min(caps['evasion_cap'],.02+.08*b['spd']/(20+6*lv)+fx.get('EVA',0)/100);cm=min(caps['crit_multiplier_cap'],1.5+fx.get('CRIT_DMG',0)/100)
 def attack(item,factor=1):
  iw=W[item['kind']];q=1.1 if item['class']=='craft' else 1 if item['class']=='unique' else R[rarity]['baseMul'];ap=A[APT[job['id']][item['kind']]];h=base if item['hands']==2 else 1
  wp=tier['weaponBase']*iw['power']*q*en*ap*h;stat=sum(b[k]*v for k,v in iw['dependency'].items());pierce=min(.9,fx.get('DEF_PIERCE',0)/100+(iw['pierce'] if traitMode=='WORK3_retained' else 0))
  dmg=(stat+wp)*100/(100+enemyDef*(1-pierce))*(1+crit*(cm-1))
  # Expected normal damage; type/status specialization gets a separate matching-target scenario.
  if advantage:dmg*=1+max([v for k,v in fx.items() if k.startswith(('TYPE_BONUS:','VS_STATUS:','ELEM_DMG:'))]+[0])/100
  allRate=fx.get('NORMAL_ALL',0)/100
  if traitMode=='WORK3_retained':allRate=max(allRate,iw['normalAll']);dmg*=sum(iw['hits'])
  if allRate:dmg*=allRate # One-target cost of all-target conversion; no fabricated 6-enemy multiplier.
  return dmg*(1+min(caps['extra_hit_cap'],fx.get('EXTRA_HIT',0)/100)*.5)*factor
 dmg=attack(g)+(attack(dual,P['dual']['second']) if dual else 0)
 spell=(3+1.8*tier['spellLevelBase'])*rar*en*w['spell']*A[APT[job['id']][g['kind']]]*(base if g['hands']==2 else 1)
 heal=(b['mag']+spell)*1.4*(1+fx.get('HEAL_POWER',0)/100)
 resist=min(caps['element_resist_cap'],fx.get('ELEM_RES:'+element,0)/100)
 physical=(1-evade)*(1-min(.7,fx.get('PHYS_CUT',0)/100+shieldCut))*100/(100+b['def'])
 magical=(1-min(.7,fx.get('MAGIC_CUT',0)/100+shieldCut))*100/(100+b['res'])*(1-resist)
 support=1+min(.5,fx.get('PARTY_BUFF_POWER',0)/100)
 shieldBash=b['def']*1.15*100/(100+enemyDef) if shield else 0
 return {'normalDamage':dmg,'magicDamage':(b['mag']+spell)*1.8*100/(100+enemyDef),'physicalEHP':b['hp']/physical,'elementEHP':b['hp']/magical,'heal':heal,'support':support,'spd':b['spd'],'shieldBash':shieldBash,'rawCounter':fx.get('COUNTER',0),'rawEvasion':fx.get('EVA',0)}

rows=[];roll_cache={};base_cache={}
# All public weapons against same-kind/same-hand legendary & origin, all 50 actual proposed jobs.
for gi,g in enumerate([x for x in public if x['slot']=='weapon']):
 rollsG=rolls(g,'unique',20261206+gi);roll_cache[g['id']]=rollsG
 baseG=dict(g,uniquePool={},fixedEffects={},excludedCommonIds=[],addedElement=None,**{'class':'generic'})
 for quality in ['legendary','origin']:
  rollsB=rolls(baseG,quality,20261206+gi)
  for jid,job in jobs.items():
   lv=min(99,5+(g['star']-1)*10)
   for match in [False,True]:
    av=[evaluate(g,x,job,lv,advantage=match) for x in rollsG];bv=[evaluate(baseG,x,job,lv,quality,advantage=match) for x in rollsB]
    row={'equipment':g['id'],'job':jid,'star':g['star'],'kind':g['kind'],'hands':g['hands'],'comparison':quality,'target':'matching_specialization' if match else 'neutral','samples':64}
    for metric in ['normalDamage','magicDamage','physicalEHP','elementEHP','heal','support']:
     a=statistics.mean(x[metric] for x in av);b=statistics.mean(x[metric] for x in bv);row[metric+'Ratio']=a/b
    rows.append(row)
table('item-job-comparison.csv',rows)
# Every dedicated shield measured with the same-star generic sword on every job.
shieldrows=[]
for si,sg in enumerate([g for g in public if g['slot']=='shield']):
 sword=next(g for g in G if g['class']=='generic' and g['newDrop'] and g['kind']=='sword' and g['star']==sg['star']);shroll=rolls(sg,'unique',20261206+si);generic=dict(sg,uniquePool={},fixedEffects={},excludedCommonIds=[],**{'class':'generic'});baseRoll=rolls(generic,'legendary',20261206+si)
 for jid,job in jobs.items():
  for elem in ['fire','ice','thunder','water','wind','earth','light','dark']:
   a=[evaluate(sword,{},job,5+(sg['star']-1)*10,'common',shield=sg,shieldRaw=x,element=elem) for x in shroll];b=[evaluate(sword,{},job,5+(sg['star']-1)*10,'common',shield=generic,shieldRaw=x,element=elem) for x in baseRoll]
   shieldrows.append({'equipment':sg['id'],'job':jid,'element':elem,'physicalEHPRatio':statistics.mean(x['physicalEHP'] for x in a)/statistics.mean(x['physicalEHP'] for x in b),'elementEHPRatio':statistics.mean(x['elementEHP'] for x in a)/statistics.mean(x['elementEHP'] for x in b),'shieldBashRatio':statistics.mean(x['shieldBash'] for x in a)/statistics.mean(x['shieldBash'] for x in b)})
table('shield-job-comparison.csv',shieldrows)
# Reference loadouts across base multiplier, effect multiplier, defenses and category-trait interpretations.
loads=[]
for star in [1,4,7,12]:
 def gen(kind,h=1):return next(g for g in G if g['class']=='generic' and g['newDrop'] and g['kind']==kind and g['hands']==h and g['star']==star)
 for jid in jobs:
  for config in ['small_shield','shield','great_shield','dual','twohand_physical','twohand_magic']:
   main=gen('axe',2) if config=='twohand_physical' else gen('staff',2) if config=='twohand_magic' else gen('sword')
   sh=gen(config) if config.endswith('shield') else None;du=gen('sword') if config=='dual' else None
   for base,enchant,trait in [(1.4,1.5,'removed'),(1.6,1.25,'removed'),(1.6,1.5,'removed'),(1.6,1.75,'removed'),(1.8,1.5,'removed'),(1.6,1.5,'WORK3_retained')]:
    raw={'STR':2*star,'DEX':2*star,'MAG':2*star,'CRT':4};sf={'DEF':2*star,'RES':2*star,'COUNTER':4};df={'STR':2*star,'DEX':2*star,'CRT':4}
    for enemyDef in [50,200,500]:loads.append(dict(star=star,job=jid,config=config,baseMultiplier=base,enchantMultiplier=enchant,categoryTraits=trait,enemyDef=enemyDef,**evaluate(main,raw,jobs[jid],min(99,5+(star-1)*10),'legendary',base=base,enchant=enchant,shield=sh,shieldRaw=sf,dual=du,dualRaw=df,traitMode=trait,enemyDef=enemyDef)))
table('loadout-sensitivity.csv',loads)
# All pairs of dedicated one-hand weapons, max facility/enhancement rolls; compare actual combat caps.
stress=[];dw=[g for g in public if g['dualEligible']];fmax=max(float(x['value_mul']) for x in S['enchantGrades'])
checks={'CRT':85,'CRIT_DMG':150,'EVA':60,'COUNTER':35,'EVA_COUNTER':35,'EXTRA_HIT':40,'MP_SAVE':50,'PHYS_CUT':70,'MAGIC_CUT':70,'LIFESTEAL':25,'DEF_PIERCE':90}
for a,b in itertools.combinations_with_replacement(dw,2):
 fx=collections.Counter()
 for g in [a,b]:fx.update({k:v*1.2*fmax*1.1 for k,v in g['uniquePool'].items()})
 for k,cap in checks.items():
  if fx[k]:stress.append({'main':a['id'],'offhand':b['id'],'effect':k,'maxRawPair':fx[k],'combatCap':cap,'wouldClamp':fx[k]>cap,'scope':'four_unique_candidates_only; excludes common/armor/passives'})
table('dual-effect-stress.csv',stress)
# Maximum DEF buff and shield-cut sensitivity for the exact existing shield-bash dependency.
synergy=[]
for sg in [g for g in public if g['slot']=='shield']:
 for buff in [0,.5,1]:
  for cut in [0,.10,.25,.70]:
   sword=next(g for g in G if g['class']=='generic' and g['newDrop'] and g['kind']=='sword' and g['star']==sg['star'])
   m=evaluate(sword,{},jobs['knight'],min(99,5+(sg['star']-1)*10),'common',shield=sg,shieldRaw=sg['uniquePool'],shieldCut=cut)
   synergy.append({'shield':sg['id'],'defBuff':buff,'shieldSkillCut':cut,'shieldBash':m['shieldBash']*(1+buff),'physicalEHP':m['physicalEHP'],'method':'DEF-bash multiplier only; cuts are scenarios not all jointly attainable'})
table('shield-skill-sensitivity.csv',synergy)
# Numerical Pareto flags are review candidates, never proof that effects are equivalent.
flags=[]
for s in public:
 for t in public:
  if s['id']>=t['id'] or (s['star'],s['kind'],s['hands'])!=(t['star'],t['kind'],t['hands']):continue
  if s['fixedEffects']!=t['fixedEffects'] or s['addedElement']!=t['addedElement']:continue
  if set(s['uniquePool'])!=set(t['uniquePool']):continue
  for a,b in [(s,t),(t,s)]:
   if a['class']==b['class'] and all(a['uniquePool'][k]>=v for k,v in b['uniquePool'].items()) and any(a['uniquePool'][k]>v for k,v in b['uniquePool'].items()):flags.append({'dominant':a['id'],'dominated':b['id'],'reason':'same base class, same keys, higher-or-equal all raw unique values','seasonal':a['seasons']!=['all']})
table('dominance-review.csv',flags or [{'dominant':'none','dominated':'none','reason':'no exact-key numerical dominance','seasonal':False}])
(O/'performance-meta.json').write_text(json.dumps({'publicItems':len(public),'jobs':len(jobs),'rollsPerItem':64,'itemJobRows':len(rows),'shieldJobRows':len(shieldrows),'loadoutRows':len(loads),'dualStressRows':len(stress),'maxFacilityMultiplier':fmax,'exactKeyDominancePairs':len(flags),'usesActualCombatEngine':False,'limitations':['AI/MP rotations/AP/cost/accuracy/target-count not simulated','no proof of all skill combinations','matching specialization is a conditional proxy','shield generic baseline is legendary base and legendary affixes','DEX common rule is STR clone, pending WORK6'],'categoryCommonTraitsDefault':'removed per user; WORK3_retained sensitivity also emitted'},ensure_ascii=False,indent=2)+'\n')
print('performance',len(rows),len(shieldrows),len(loads),'dominance',len(flags))

# Low-star specialized weapons vs next-star generic: same job, level and armor.
low=[]
for gi,g in enumerate([g for g in public if g['slot']=='weapon' and g['star']<=4]):
 ng=next(x for x in G if x['class']=='generic' and x['newDrop'] and x['star']==g['star']+1 and x['kind']==g['kind'] and x['hands']==g['hands'])
 for jid in ['warrior','thief','black_mage','white_mage']:
  for match in [False,True]:
   a=[evaluate(g,r,jobs[jid],10*g['star']+5,advantage=match,armorStar=ng['star']) for r in rolls(g,'unique',20261206+gi)]
   b=[evaluate(ng,r,jobs[jid],10*g['star']+5,'legendary',advantage=match,armorStar=ng['star']) for r in rolls(ng,'legendary',20261206+gi)]
   low.append({'lowItem':g['id'],'higherItem':ng['id'],'job':jid,'target':'match' if match else 'neutral','normalRatio':statistics.mean(x['normalDamage'] for x in a)/statistics.mean(x['normalDamage'] for x in b),'healRatio':statistics.mean(x['heal'] for x in a)/statistics.mean(x['heal'] for x in b),'supportRatio':statistics.mean(x['support'] for x in a)/statistics.mean(x['support'] for x in b)})
table('low-star-niches.csv',low)
