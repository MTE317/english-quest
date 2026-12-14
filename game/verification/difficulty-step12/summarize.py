"""Aggregate actual game payments from the campaign artifacts, fail closed on missing paired seeds."""
import argparse
import csv
from collections import Counter, defaultdict
from pathlib import Path
import gzip
import json
from statistics import median

RUNTIME = 'd72ae12bc53898cf1679ff156062facdf89f3cbd'
ARMS = "ABCDEFG"
PROFILES = ('beginner', 'standard', 'expert')
STARTS = (1, 401)
INPUT = ('drops', 'banked', 'sales', 'salvages', 'spent', 'enhancementTargets')
SCALARS = ('battles','wins','stones','enhancementAttempts','enhancementSuccesses','gold','stoneBlocks','goldBlocks')

def pct(nums, p):
    if not nums:
        return None
    nums = sorted(nums)
    j = (len(nums) - 1) * p
    i = int(j)
    return round(nums[i]+(nums[min(i+1,len(nums)-1)]-nums[i])*(j-i), 2)

def dump(path, rows):
    assert rows
    with open(path, 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys(), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)

def collect(folder, cohort, count, max_battles=300):
    seen = {}
    for start in cohort:
        for arm in ARMS:
            for profile in PROFILES:
                path = folder / f'eq12-{arm}-{start}/{profile}.json.gz'
                with gzip.open(path, 'rt', encoding='utf-8') as f:
                    data = json.load(f)
                assert data['commit']==RUNTIME and data['limit']==max_battles and data['perCase']==count
                runs = [r for p in data['results'].values() for r in p['runs']]
                assert {r['seedIndex'] for r in runs}==set(range(start,start+count))
                for r in runs:
                    audit = r['step12']
                    assert audit['variant']==arm and audit['profile']==profile
                    assert sum(x['battles'] for x in audit['table'].values())==r['battles']
                    assert sum(x['wins'] for x in audit['table'].values())==r['wins']
                    assert sum(sum(x['drops'].values()) for x in audit['table'].values())>=r['carries']
                    assert sum(sum(x['banked'].values()) for x in audit['table'].values())==r['carries']
                    all_rows = audit['table'].values()
                    assert sum(x['enhancementAttempts'] for x in all_rows)==sum(x['enhancementSuccesses'] for x in all_rows)
                    matches = (r['economy'].get('enhance') or {}).get('gold',0)
                    assert sum(x['gold'] for x in all_rows)==-matches
                    key=(arm,profile,start,r['seedIndex'])
                    assert key not in seen
                    seen[key]=r
    assert len(seen)==len(ARMS)*len(PROFILES)*len(cohort)*count
    return seen

def report(runs):
    rows=[]
    pair_rows=[]
    for (arm,profile,start,seed), trial in sorted(runs.items()):
        control=runs['A',profile,start,seed]
        assert trial['campaignSeed']==control['campaignSeed']
        st=trial['step12']
        def cleared(r):
            return int(any(x['site']=='map5_sector_zero' and x['bossDefeated'] for x in r['naturalAcceptance']['clears']))
        def sum_field(r, f):
            return sum(x[f] for x in r['step12']['table'].values())
        pair_rows.append(dict(arm=arm,profile=profile,cohort=start,seed=seed,rawSeed=trial['campaignSeed'],
          finalCleared=cleared(trial),controlCleared=cleared(control),battles=trial['battles'],questions=trial['asked'],
          wipes=trial['wipes'],gold=trial['final']['gold'],battleDelta=trial['battles']-control['battles'],
          questionDelta=trial['asked']-control['asked'],wipeDelta=trial['wipes']-control['wipes'],
          enhanceCount=sum_field(trial,'enhancementSuccesses'),enhanceDelta=sum_field(trial,'enhancementSuccesses')-sum_field(control,'enhancementSuccesses'),
          enhanceGold=sum_field(trial,'gold'),enhanceGoldDelta=sum_field(trial,'gold')-sum_field(control,'gold'),
          essentialOutages=len(trial['step8']['misses'])))
        for star in range(1,8):
            k=str(star)
            raw=st['table'].get(k,{})
            out=dict(arm=arm,profile=profile,cohort=start,seed=seed,star=star,reached=k in st['entries'])
            out.update({f:raw.get(f,0) for f in SCALARS})
            out.update({f:json.dumps(raw.get(f,{}),ensure_ascii=False,sort_keys=True,separators=(',',':')) for f in INPUT})
            promotions=[g for g in trial['naturalAcceptance']['gearUpdates']
                        if g['type']=='equip' and g['star']==star and not g.get('starter')]
            upgraded=[g for g in promotions if g.get('former') and g['former']['star']<star]
            out.update(equipEvents=len(promotions),switchFromLower=len(upgraded),
                switchFromEnhancedLower=sum(g['former']['enh']>0 for g in upgraded),
                firstOwnedEquip=min((g['battle'] for g in promotions),default=None))
            higher=st['firstHigher'].get(k)
            weapons=[g['enh'] for g in (higher or {}).get('weapons',[]) if g]
            old=[g['enh'] for g in (higher or {}).get('weapons',[]) if g and g['star']==star]
            out.update(nextSite=(higher or {}).get('site'),nextBattle=(higher or {}).get('battle'),
                nextAllWeaponsP50=median(weapons) if weapons else None,nextPriorStarWeapons=len(old) if higher else None,
                nextPriorStarWeaponsPlus3=sum(n>=3 for n in old) if higher else None,
                nextPriorStarWeaponsPlus10=sum(n>=10 for n in old) if higher else None)
            rows.append(out)
    return rows,pair_rows

def aggregate(rows):
    groups=defaultdict(list)
    for r in rows:
        groups[tuple(r[k] for k in ('arm','profile','cohort','star'))].append(r)
    out=[]
    for key,group in sorted(groups.items()):
        d=dict(zip(('arm','profile','cohort','star'),key))
        observed=[r for r in group if r['reached']]
        d.update(trials=len(group),reached=len(observed),progressed=sum(r['nextBattle'] is not None for r in group))
        for field in SCALARS:
            d[field+'Total']=sum(r[field] for r in group)
            d[field+'P50']=pct([r[field] for r in observed],.5)
        for f in INPUT:
            counter=Counter()
            for r in group:
                counter.update(json.loads(r[f]))
            d[f]=json.dumps(counter,ensure_ascii=False,sort_keys=True,separators=(',',':'))
        for f in ('equipEvents','switchFromLower','switchFromEnhancedLower'):
            d[f+'Total']=sum(r[f] for r in group)
        d['firstOwnedEquipP50']=pct([r['firstOwnedEquip'] for r in group if r['firstOwnedEquip'] is not None],.5)
        d['nextAllWeaponsP50']=pct([r['nextAllWeaponsP50'] for r in group if r['nextAllWeaponsP50'] is not None],.5)
        for f in ('nextPriorStarWeapons','nextPriorStarWeaponsPlus3','nextPriorStarWeaponsPlus10'):
            d[f+'Total']=sum(r[f] for r in group if r[f] is not None)
        out.append(d)
    return out

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('artifact_root',type=Path)
    p.add_argument('out',type=Path)
    a=p.parse_args()
    a.out.mkdir(exist_ok=True,parents=True)
    a_rows,a_pairs=report(collect(a.artifact_root,STARTS,3))
    dump(a.out/'by-star-series.csv',a_rows)
    dump(a.out/'by-star.csv',aggregate(a_rows))
    dump(a.out/'paired-campaigns.csv',a_pairs)
