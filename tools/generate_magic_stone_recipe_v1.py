#!/usr/bin/env python3
"""Generate the production tables from the reviewed, explicit assignment in resolved.json.
Run verify_magic_stone_live_placement.mjs before --check. No runtime reroll of recipes.
"""
import argparse
import collections
import json
import pathlib

ROOT=pathlib.Path(__file__).resolve().parents[1]
DOC=ROOT/'docs/design/magic-stone-production-20261229'
bands=['low','mid','high']
groups=['blade','assault','reach','ranged','focus']
rates={'normal':{.20,.25,.30,.35,.40,.55},'strong':{.35,.45},'midboss':{.40},'boss':{.50},'bounty':{1.0}}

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
    assert len(uniques)==len(source['uniqueSources'])==186
    assert set(uniques)=={u['enemyId'] for u in source['uniqueSources']}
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
    assigned=set()
    shared=0
    generated=[]
    for r in recipes:
        tier,e,g,id=r['tier'],r['effectId'],r['group'],r['enemyId']
        n=bands.index(tier)
        assert r['itemId']==f"gem_{g}_{e}_{tier}"
        assert r['core']==(5,15,25)[n] and r['imprint']==n+1 and r['gold']==(1500,20000,100000)[n]
        assert r['catalyst']==(0 if g=='all' else (1,2,2)[n])
        u=uniques[id]
        assert band(u['firstStar'])==n and (e,id) not in assigned
        assigned.add((e,id))
        used[id]+=1
        assert r['firstStar']==max(u['firstStar'],effects[e]['firstImprintStar']),r['itemId']
        if any(site_meta[s]['star']<=r['firstStar'] for s in where[e].intersection(u['sites'])):
            shared+=1
        option=[{'id':'ms_core_'+tier,'qty':r['core']},{'id':'ms_imprint_'+e,'qty':r['imprint']}]
        if r['catalyst']:
            option.append({'id':'ms_catalyst_'+g,'qty':r['catalyst']})
        option.append({'id':f'ms_unique_{tier}_{id}','qty':1})
        generated.append({'itemId':r['itemId'],'gold':r['gold'],'options':[option]})
    assert set(used)==set(uniques)
    assert all(used[id]==1 for id,u in uniques.items() if u['role']=='bounty')
    assert shared==282
    # Keep existing approved names where the old material actually maps to
    # this enemy; generate otherwise distinct readable, spoiler-gated names.
    old=ROOT/'docs/design/equipment-magic-stones-20261229/material-design-v3/magic-stone-material-candidate.json'
    old_catalog=json.loads(old.read_text(encoding='utf-8'))['material_catalog']
    names={r['enemy_id']:r['name'] for r in old_catalog}
    materials=[]
    used_name=set()
    suffix={'normal':'魔晶','strong':'霊核','midboss':'証片','boss':'秘晶','bounty':'討伐証'}
    for id,u in uniques.items():
        tier=bands[band(u['firstStar'])]
        name=names.get(id) or u['name']+'の'+suffix[u['role']]
        if name in used_name:name=u['name']+'の固有晶'
        assert name not in used_name
        used_name.add(name)
        materials.append(dict(id=f'ms_unique_{tier}_{id}',name=name,tier=tier,enemyId=id,role=u['role'],chance=u['chance'],
                 minStar=u['firstStar'],maxStar=max(site_meta[s]['star'] for s in u['sites']),sites=u['sites']))
    imprints=[dict(effectId=e,id='ms_imprint_'+e,name=r['name']+'の刻印石',firstStar=r['firstImprintStar']) for e,r in effects.items()]
    report={
      'basis':source['reviewBase'],'sites':len(sites),'imprintSlots':sum(map(len,where.values())),
      'uniqueMaterials':len(materials),'uniqueRoleCounts':dict(collections.Counter(u['role'] for u in materials)),
      'uniqueTierCounts':dict(collections.Counter(u['tier'] for u in materials)),
      'recipes':len(recipes),'uniqueSlots':sum(used.values()),'uniqueUsed':len(used),
      'sameSiteByFirstStar':shared,'alternativeCount':0,
      'firstStarCounts':{b:dict(sorted(collections.Counter(r['firstStar'] for r in recipes if r['tier']==b).items())) for b in bands},
    }
    return {
      ROOT/'game/js/magic-stone-recipe-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (production B-4).\nexport const MAGIC_STONE_RECIPES='+write_json(generated)+';\n',
      ROOT/'game/js/magic-stone-unique-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (live B-3).\nexport const MAGIC_STONE_UNIQUE_MATERIALS='+write_json(materials)+';\n',
      ROOT/'game/js/magic-stone-imprint-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (production B-2).\nexport const MAGIC_STONE_IMPRINTS='+write_json(imprints)+';\nexport const MAGIC_STONE_SITE_IMPRINTS='+write_json({s['siteId']:s['imprintEffectIds'] for s in sites})+';\n',
      DOC/'structural-validation.json':json.dumps(report,ensure_ascii=False,indent=2)+'\n',
    }

def main():
    p=argparse.ArgumentParser();p.add_argument('--check',action='store_true');args=p.parse_args()
    for path,content in outputs().items():
        if args.check:
            if path.read_text(encoding='utf-8')!=content:raise SystemExit('Generated source differs: '+str(path))
        else:path.write_text(content,encoding='utf-8',newline='\n')
    print('Magic stone production source verified: 66 effects / 660 slots / 186 uniques / 738 recipes.')
if __name__=='__main__':main()
