#!/usr/bin/env python3
"""Production B2-4: regenerate material/recipe data from reviewed candidate and verified live placement.
Run tools/verify_magic_stone_live_placement.mjs first; --check asserts byte equality.
Stdlib deterministic optimisation, no runtime balance/effect changes.
"""
import argparse
import collections
import copy
import json
import pathlib
import random

ROOT=pathlib.Path(__file__).resolve().parents[1]
DOC=ROOT/'docs/design/magic-stone-production-20261229'
bands=['low','mid','high']
groups=['blade','assault','reach','ranged','focus']
rates={'normal':.20,'strong':.35,'midboss':.40,'boss':.50,'bounty':.80}

def read(name):
    return json.loads((DOC/name).read_text(encoding='utf-8'))
def write_json(row):
    return json.dumps(row,ensure_ascii=False,separators=(',',':'))
def band(star):
    return (star-1)//4

def outputs():
    source=read('candidate.json'); live=read('live-placement.json')
    sites=copy.deepcopy(source['sites'])
    site_meta={s['siteId']:s for s in sites}
    assert len(sites)==len(site_meta)==123
    assert {s['siteId']:(s['star'],s['kind']) for s in sites}=={s['siteId']:(s['star'],s['kind']) for s in live['sites']}
    effects={e['effectId']:e for e in source['effects']}
    assert len(effects)==65
    uniques={u['enemyId']:u for u in live['uniqueSources']}
    assert len(uniques)==186
    assert set(uniques)=={u['enemyId'] for u in source['uniqueSources']}
    for u in source['uniqueSources']:
        a=uniques[u['enemyId']]
        assert a['role']==u['role'] and a['firstStar']==u['firstStar'] and set(a['sites'])==set(u['siteIds']) and rates[a['role']]==u['chance']
        assert len(a['multipleRoles'])==1
    def overlap_n(ss, recipes):
        where={e:{s['siteId'] for s in ss if e in s['imprintEffectIds']} for e in effects}
        return {b:sum(any(where[r['effectId']]&set(uniques[e]['sites']) for e in r['primaryEnemyIdsByBand']) for r in recipes if r['tier']==b) for b in bands}
    recipes=copy.deepcopy(source['recipes'])
    before=overlap_n(sites,recipes)
    # Preserve the exact multiplicity and main starting site of each imprint.
    where={e:{s['siteId'] for s in sites if e in s['imprintEffectIds']} for e in effects}
    low=[u for u in uniques.values() if band(u['firstStar'])==0 and u['role']!='bounty']
    site_ids=list(site_meta)
    site_u={s:{u['enemyId'] for u in low if s in u['sites']} for s in site_ids}
    early={e:{s['siteId'] for s in sites if s['star']==r['firstImprintStar'] and s['kind']=='main'} for e,r in effects.items()}
    need={e:5 if r['weaponSpecific'] else 1 for e,r in effects.items()}
    low_primary={(r['effectId'],r['group']):r['primaryEnemyIdsByBand'][0] for r in recipes if r['tier']=='low'}
    effective_star=lambda e,id:max(effects[e]['firstImprintStar'],uniques[id]['firstStar'])
    target={(e,g):effective_star(e,id) for (e,g),id in low_primary.items()}
    demand={e:collections.Counter(star for (ef,_),star in target.items() if ef==e) for e in effects}
    def cover(e):
        return set().union(*(site_u[s] for s in where[e]))
    def value(e):
        available=collections.Counter(effective_star(e,id) for id in cover(e))
        return sum(min(count,available[star]) for star,count in demand[e].items())
    other={(r['effectId'],r['group'],r['tier']):set().union(*(set(uniques[id]['sites']) for id in r['primaryEnemyIdsByBand'][1:])) for r in recipes if r['tier']!='low'}
    def upper_value(e):
        return sum(bool(where[e]&locs) for (ef,g,t),locs in other.items() if ef==e)
    def legal(e,old,new):
        return site_meta[new]['star']>=effects[e]['firstImprintStar'] and new not in where[e] and (old not in early[e] or new in early[e] or len(where[e]&early[e])>1)
    # Improve low-tier same-site co-collection capacity, not just the number
    # of distinct effects with at least one convenient recipe. 1-to-1 swaps
    # preserve per-site sizes, per-effect sizes, first-star access and parity.
    rng=random.Random(20261229)
    accepted=0
    # Equal-score swaps occasionally escape local traps while preserving
    # first-access. Use only low-band-relevant moves; other sites need not move.
    for _ in range(160000):
        x,y=rng.sample(site_ids,2)
        if not (site_u[x] or site_u[y]):continue
        a,b=rng.choice(site_meta[x]['imprintEffectIds']),rng.choice(site_meta[y]['imprintEffectIds'])
        if a==b or not legal(a,x,y) or not legal(b,y,x):continue
        base=value(a)+value(b)
        upper=upper_value(a)+upper_value(b)
        where[a].remove(x);where[a].add(y)
        where[b].remove(y);where[b].add(x)
        gain=value(a)+value(b)-base
        if (gain>0 or gain==0 and rng.random()<.005) and upper_value(a)+upper_value(b)>=upper:
            site_meta[x]['imprintEffectIds'].remove(a);site_meta[x]['imprintEffectIds'].append(b)
            site_meta[y]['imprintEffectIds'].remove(b);site_meta[y]['imprintEffectIds'].append(a)
            accepted+=1
        else:
            where[a].remove(y);where[a].add(x)
            where[b].remove(x);where[b].add(y)
    # Maintain each original weapon/grade's first access, not merely
    # an aggregate count. Each group has its own exact candidate ★ ceiling.
    picks={}
    used=collections.Counter()
    for effect in effects:
        available=set(u['enemyId'] for u in low)
        overlap=cover(effect)
        assignment=[(key,star) for key,star in target.items() if key[0]==effect]
        assignment.sort(key=lambda pair:(pair[1],sum(bool(where[effect]&other.get((effect,pair[0][1],tier),set())) for tier in ('mid','high')),pair[0][1]))
        for (e,g),star in assignment:
            eligible={id for id in available if effective_star(e,id)==star}
            key=min(eligible,key=lambda id:(id not in overlap,used[id],id!=low_primary[(e,g)],id))
            available.remove(key);picks[(e,g)]=key;used[key]+=1
    notused=set(u['enemyId'] for u in low)-set(picks.values())
    for id in sorted(notused):
        for key,old in picks.items():
            e,g=key
            if used[old]<2 or id in [x for (ef,_),x in picks.items() if ef==e]:continue
            if old in cover(e) and id not in cover(e):continue
            if effective_star(e,id)!=target[key]:continue
            picks[key]=id;used[old]-=1;used[id]+=1;break
        else:
            raise AssertionError('Unused low source: '+id)
    for r in recipes:
        r['primaryEnemyIdsByBand'][0]=picks[(r['effectId'],r['group'])]
        r['imprintAndPrimaryFirstStar']=max(effects[r['effectId']]['firstImprintStar'],*(uniques[id]['firstStar'] for id in r['primaryEnemyIdsByBand']))
    # Apply the revision after the seeded optimizer so the 65 original
    # families keep their locations, materials and paid option indices.
    revision=read('stone-revision.json')
    aim=revision['aim']
    effects[aim['id']]=dict(effectId=aim['id'],name=aim['name'],weaponSpecific=False,firstImprintStar=1)
    where[aim['id']]=set(revision['aimSites'])
    early[aim['id']]={s for s in where[aim['id']] if site_meta[s]['star']==1 and site_meta[s]['kind']=='main'}
    for site in revision['aimSites']:
        site_meta[site]['imprintEffectIds'].append(aim['id'])
    for i,tier in enumerate(bands):
        ids=revision['aimMaterials'][:i+1]
        star=max(uniques[k]['firstStar'] for k in ids)
        assert star==1+4*i
        recipes.append(dict(itemId='gem_all_atk_hit_'+tier,effectId='atk_hit',group='all',tier=tier,
                            core=(5,15,25)[i],imprint=i+1,catalyst=0,gold=(1500,20000,100000)[i],
                            primaryEnemyIdsByBand=ids,imprintAndPrimaryFirstStar=star))
    assert len(effects)==66
    replacements=revision['earlyHigh']
    assert len(replacements)==27 and set(replacements)<={r['itemId'] for r in recipes}
    early_used=collections.defaultdict(set)
    assert collections.Counter(len(s['imprintEffectIds']) for s in sites)=={5:78,6:45}
    assert all(len(set(s['imprintEffectIds']))==len(s['imprintEffectIds']) for s in sites)
    assert all(len(where[e])==10 and where[e]&early[e] and min(site_meta[s]['star'] for s in where[e])==effects[e]['firstImprintStar'] for e in effects)
    assert len(recipes)==len({r['itemId'] for r in recipes})==738
    assert collections.Counter(r['tier'] for r in recipes)==dict.fromkeys(bands,246)
    primary_use=set(); alt_use=set(); rank_primary=collections.defaultdict(list)
    generated=[]
    for r in recipes:
        n=bands.index(r['tier']); expected=(5,15,25)[n]
        assert r['core']==expected and r['imprint']==n+1 and r['gold']==(1500,20000,100000)[n]
        assert r['catalyst']==(0 if r['group']=='all' else n+1)
        assert r['itemId']==f"gem_{r['group']}_{r['effectId']}_{r['tier']}"
        assert effects[r['effectId']]['weaponSpecific']==(r['group']!='all')
        assert len(r['primaryEnemyIdsByBand'])==n+1 and len(set(r['primaryEnemyIdsByBand']))==n+1
        common=[{'id':'ms_core_'+r['tier'],'qty':expected},{'id':'ms_imprint_'+r['effectId'],'qty':n+1}]
        if r['catalyst']:common.append({'id':'ms_catalyst_'+r['group'],'qty':n+1})
        required=[]
        for i,id in enumerate(r['primaryEnemyIdsByBand']):
            assert band(uniques[id]['firstStar'])==i and uniques[id]['role']!='bounty'
            primary_use.add(id)
            rank_primary[(r['effectId'],r['tier'],i)].append(id)
            required.append({'id':'ms_unique_'+bands[i]+'_'+id,'qty':1})
        options=[common+required]
        if 'alternative' in r:
            alt=r['alternative'];i=alt['bandIndex'];id=alt['bountyEnemyId']
            assert n>0 and 0<=i<=n and uniques[id]['role']=='bounty' and band(uniques[id]['firstStar'])==i
            alt_use.add(id);other=required.copy();other[i]={'id':'ms_unique_'+bands[i]+'_'+id,'qty':1}
            options.append(common+other)
        if r['itemId'] in replacements:
            enemy=replacements[r['itemId']]
            key=r['effectId']
            star=10 if key in ('phys_slash','phys_blunt','race_beast') else 9
            assert n==2 and uniques[enemy]['firstStar']==star and uniques[enemy]['role']!='bounty'
            assert enemy not in early_used[key] and star<r['imprintAndPrimaryFirstStar']
            early_used[key].add(enemy)
            r['earlyHighEnemyId']=enemy
            r['earliestOptionStar']=star
            options.append(common+required[:2]+[{'id':'ms_unique_high_'+enemy,'qty':1}])
        generated.append({'itemId':r['itemId'],'gold':r['gold'],'options':options})
    assert all(len(ids)==len(set(ids)) for ids in rank_primary.values())
    assert len(primary_use)==141 and len(alt_use)==45 and primary_use|alt_use==set(uniques)
    assert sum(len(r['primaryEnemyIdsByBand']) for r in recipes)==1476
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
        materials.append(dict(id=f'ms_unique_{tier}_{id}',name=name,tier=tier,enemyId=id,role=u['role'],chance=rates[u['role']],
                 minStar=u['firstStar'],maxStar=max(site_meta[s]['star'] for s in u['sites']),sites=u['sites']))
    imprints=[dict(effectId=e,id='ms_imprint_'+e,name=r['name']+'の刻印石',firstStar=r['firstImprintStar']) for e,r in effects.items()]
    after=overlap_n(sites,recipes)
    report={
      'basis':source['reviewBase'],'candidate_placement_basis':source['placementBasis'],
      'sites':len(sites),'imprintSlots':sum(len(s['imprintEffectIds']) for s in sites),
      'uniqueMaterials':len(materials),'uniqueRoleCounts':dict(collections.Counter(u['role'] for u in materials)),
      'uniqueTierCounts':dict(collections.Counter(u['tier'] for u in materials)),
      'recipes':len(recipes),'primarySlots':1476,'primaryUniqueUsed':len(primary_use),'alternativeBountyUsed':len(alt_use),
      'earlyHighCount':len(replacements),'alternativeCount':sum('alternative' in r for r in recipes),
      'acceptedImprintSwaps':accepted,'sameSiteOverlapBefore':before,'sameSiteOverlapAfter':after,
      'firstStarCountsBefore':{b:dict(sorted(collections.Counter(r['imprintAndPrimaryFirstStar'] for r in source['recipes'] if r['tier']==b).items())) for b in bands},
      'firstStarCountsAfter':{b:dict(sorted(collections.Counter(r.get('earliestOptionStar',r['imprintAndPrimaryFirstStar']) for r in recipes if r['tier']==b).items())) for b in bands},
      'lowGroupFirstStarAfter':{g:dict(sorted(collections.Counter(r.get('earliestOptionStar',r['imprintAndPrimaryFirstStar']) for r in recipes if r['tier']=='low' and r['group']==g).items())) for g in groups+['all']},
      'caveat':'同地点の候補重複・初出★の構造検証のみ。確率ドロップ・G・触媒・解放経路・実周回数は実戦検証が必要。',
    }
    # Retain both the candidate and the fully resolved design for review.
    resolved={**source,'effects':list(effects.values()),'sites':sites,'recipes':recipes}
    return {
      ROOT/'game/js/magic-stone-recipe-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (production B-4).\nexport const MAGIC_STONE_RECIPES='+write_json(generated)+';\n',
      ROOT/'game/js/magic-stone-unique-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (live B-3).\nexport const MAGIC_STONE_UNIQUE_MATERIALS='+write_json(materials)+';\n',
      ROOT/'game/js/magic-stone-imprint-data.js':'// Generated by tools/generate_magic_stone_recipe_v1.py (production B-2).\nexport const MAGIC_STONE_IMPRINTS='+write_json(imprints)+';\nexport const MAGIC_STONE_SITE_IMPRINTS='+write_json({s['siteId']:s['imprintEffectIds'] for s in sites})+';\n',
      DOC/'resolved.json':json.dumps(resolved,ensure_ascii=False,indent=2)+'\n',
      DOC/'structural-validation.json':json.dumps(report,ensure_ascii=False,indent=2)+'\n',
    }

def main():
    p=argparse.ArgumentParser();p.add_argument('--check',action='store_true');args=p.parse_args()
    for path,content in outputs().items():
        if args.check:
            if path.read_text(encoding='utf-8')!=content:raise SystemExit('Generated source differs: '+str(path))
        else:path.write_text(content,encoding='utf-8')
    print('Magic stone production source verified: 66 effects / 660 slots / 186 uniques / 738 recipes.')
if __name__=='__main__':main()
