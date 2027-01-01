#!/usr/bin/env python3
"""Generate the production tables from the reviewed, explicit assignment in resolved.json.
Run verify_magic_stone_live_placement.mjs before --check. No runtime reroll of recipes.
"""
import argparse
import collections
import json
import pathlib

ROOT=pathlib.Path(__file__).resolve().parents[1]
DOC=ROOT/'docs/design/magic-stone-material-expansion-20270101'
bands=['low','mid','high']
groups=['blade','assault','reach','ranged','focus']
rates={'normal':{.20,.25,.30,.35,.40,.55},'strong':{.35,.45},'midboss':{.40},'boss':{.50},'bounty':{.80}}

def read(name):
    return json.loads((DOC/name).read_text(encoding='utf-8'))
def write_json(row):
    return json.dumps(row,ensure_ascii=False,separators=(',',':'))
def band(star):
    return (star-1)//4

def outputs():
    source=read('resolved.json')
    live=read('live-placement.json')
    sites=source['sites']
    site_meta={s['siteId']:s for s in sites}
    assert len(sites)==len(site_meta)==123
    assert {s['siteId']:(s['star'],s['kind']) for s in sites}=={s['siteId']:(s['star'],s['kind']) for s in live['sites']}
    effects={e['effectId']:e for e in source['effects']}
    assert len(effects)==len(source['effects'])==66
    for site in sites:
        ids=site['imprintEffectIds']
        assert 5<=len(ids)<=6 and len(set(ids))==len(ids) and set(ids)<=effects.keys()
    where={e:{s['siteId'] for s in sites if e in s['imprintEffectIds']} for e in effects}
    for e,locations in where.items():
        first=effects[e]['firstImprintStar']
        assert len(locations)==10 and min(site_meta[s]['star'] for s in locations)==first
        assert any(site_meta[s]['star']==first and site_meta[s]['kind']=='main' for s in locations)

    uniques={u['enemyId']:u for u in live['uniqueSources']}
    assert len(uniques)==len(source['uniqueSources'])==355
    assert set(uniques)=={u['enemyId'] for u in source['uniqueSources']}
    names={u['enemyId']:u['materialName'] for u in source['uniqueSources']}
    for u in source['uniqueSources']:
        a=uniques[u['enemyId']]
        assert a['role']==u['role'] and a['firstStar']==u['firstStar'] and set(a['sites'])==set(u['siteIds'])
        assert len(a['multipleRoles'])==1 and u['chance'] in rates[a['role']]
        a['chance']=u['chance']

    recipes=source['recipes']
    expected={f"gem_{g}_{e}_{tier}" for e,rule in effects.items()
              for g in (groups if rule['weaponSpecific'] else ['all']) for tier in bands}
    assert len(recipes)==len(expected)==738 and {r['itemId'] for r in recipes}==expected
    used=collections.Counter()
    elite={'boss','midboss','bounty'}
    common={'normal','strong'}
    shared=0
    bounty_recipes=0
    generated=[]
    for r in recipes:
        tier,e,g,ids=r['tier'],r['effectId'],r['group'],r['enemyIds']
        n=bands.index(tier)
        assert r['itemId']==f"gem_{g}_{e}_{tier}"
        assert r['core']==(5,15,25)[n] and r['imprint']==(1,2,3)[n] and r['gold']==(1500,20000,100000)[n]
        assert r['catalyst']==(0 if g=='all' else (1,3,4)[n])
        assert len(ids)==len(set(ids))==n+1,r['itemId']
        roles=[uniques[id]['role'] for id in ids]
        assert all(band(uniques[id]['firstStar'])==n for id in ids),r['itemId']
        if n==0:
            assert roles[0] in elite|common
        else:
            assert sum(role in common for role in roles)==1
            assert sum(role in elite for role in roles)==n
        assert roles.count('bounty')<=1
        bounty_recipes+=int('bounty' in roles)
        used.update(ids)
        assert r['firstStar']==max(effects[e]['firstImprintStar'],*(uniques[id]['firstStar'] for id in ids)),r['itemId']
        if any(site_meta[s]['star']<=r['firstStar'] for id in ids for s in where[e].intersection(uniques[id]['sites'])):
            shared+=1
        option=[{'id':'ms_core_'+tier,'qty':r['core']},{'id':'ms_imprint_'+e,'qty':r['imprint']}]
        if r['catalyst']:
            option.append({'id':'ms_catalyst_'+g,'qty':r['catalyst']})
        option.extend({'id':f'ms_unique_{tier}_{id}','qty':1} for id in ids)
        generated.append({'itemId':r['itemId'],'gold':r['gold'],'options':[option]})
    assert set(used)==set(uniques)
    assert sum(used.values())==1476
    assert bounty_recipes==92
    assert max(used[id] for id,u in uniques.items() if band(u['firstStar'])==0)<=8
    historical=json.loads((ROOT/'docs/design/magic-stone-production-20261229/resolved.json').read_text(encoding='utf-8'))
    previous={u['enemyId']:u for u in historical['uniqueSources']}
    current={u['enemyId']:u for u in source['uniqueSources']}
    assert previous.keys()<=current.keys()
    for id,old in previous.items():
        assert old==current[id],id  # includes stable material ID band, name, role, rate and placement
    added=[u for id,u in current.items() if id not in previous]
    assert collections.Counter(u['role'] for u in added)=={'normal':22,'strong':100}
    assert all(u['firstStar']<=3 and u['chance']==.20 and used[u['enemyId']]==3
               for u in added if u['role']=='normal')
    assert all(u['chance']==.45 for u in added if u['role']=='strong')
    assert set(site_meta)=={s for u in current.values() for s in u['siteIds']}
    prior_recipes={r['itemId']:r for r in historical['recipes']}
    earlier=changed=0
    for r in recipes:
        old=prior_recipes[r['itemId']]
        assert all(r[k]==v for k,v in old.items() if k not in ('enemyIds','firstStar','imprint','catalyst')),r['itemId']
        assert r['firstStar']<=old['firstStar'],r['itemId']
        earlier+=r['firstStar']<old['firstStar']
        changed+=r['enemyIds']!=old['enemyIds']
    assert (earlier,changed)==(34,232)
    assert collections.Counter(r['tier'] for r in recipes if any(current[id]['role']=='bounty' for id in r['enemyIds']))=={'low':55,'mid':29,'high':8}

    # Names and IDs are reviewed explicitly; existing entries retain their names.
    materials=[]
    used_name=set()
    for id,u in uniques.items():
        tier=bands[band(u['firstStar'])]
        name=names[id]
        assert name not in used_name
        used_name.add(name)
        materials.append(dict(id=f'ms_unique_{tier}_{id}',name=name,tier=tier,enemyId=id,role=u['role'],chance=u['chance'],
                 minStar=u['firstStar'],maxStar=max(site_meta[s]['star'] for s in u['sites']),sites=u['sites']))
    imprints=[dict(effectId=e,id='ms_imprint_'+e,name=r['name']+'の刻印石',firstStar=r['firstImprintStar']) for e,r in effects.items()]
    report={
      'basis':source['reviewBase'],'placementBasis':source['placementBasis'],'sites':len(sites),'imprintSlots':sum(map(len,where.values())),
      'uniqueMaterials':len(materials),'uniqueRoleCounts':dict(collections.Counter(u['role'] for u in materials)),
      'uniqueTierCounts':dict(collections.Counter(u['tier'] for u in materials)),
      'recipes':len(recipes),'uniqueSlots':sum(used.values()),'uniqueUsed':len(used),
      'newUniqueMaterials':len(added),'placements':sum(len(u['siteIds']) for u in current.values()),
      'earlierUnlockRecipes':earlier,'changedRecipes':changed,'delayedUnlockRecipes':0,
      'anySameSiteByFirstStar':shared,'alternativeCount':0,'bountyRecipeCount':bounty_recipes,
      'firstStarCounts':{b:dict(sorted(collections.Counter(r['firstStar'] for r in recipes if r['tier']==b).items())) for b in bands},
    }
    return {
      ROOT/'game/js/magic-stone-recipe-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (STEP3 expansion).\nexport const MAGIC_STONE_RECIPES='+write_json(generated)+';\n',
      ROOT/'game/js/magic-stone-unique-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (STEP3 expansion).\nexport const MAGIC_STONE_UNIQUE_MATERIALS='+write_json(materials)+';\n',
      ROOT/'game/js/magic-stone-imprint-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (production B-2).\nexport const MAGIC_STONE_IMPRINTS='+write_json(imprints)+';\nexport const MAGIC_STONE_SITE_IMPRINTS='+write_json({s['siteId']:s['imprintEffectIds'] for s in sites})+';\n',
      DOC/'structural-validation.json':json.dumps(report,ensure_ascii=False,indent=2)+'\n',
    }

def main():
    p=argparse.ArgumentParser();p.add_argument('--check',action='store_true');args=p.parse_args()
    for path,content in outputs().items():
        if args.check:
            if path.read_text(encoding='utf-8')!=content:raise SystemExit('Generated source differs: '+str(path))
        else:path.write_text(content,encoding='utf-8',newline='\n')
    print('Magic stone production source verified: 66 effects / 660 slots / 355 uniques / 738 recipes.')
if __name__=='__main__':main()
