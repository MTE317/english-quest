#!/usr/bin/env python3
"""Same exact shared discovery-frontier NEW independent seeds only.
Observed exposure medians include censored runs, clear-only medians separately.
Do not infer survival time or failures for censored campaigns.
"""
import json, statistics, sys, pathlib, tarfile, collections
def med(rows,k):return statistics.median(r[k] for r in rows) if rows else None
def grab(name):
    with tarfile.open(name,'r:gz') as t:
        fs=t.getnames();cp=next(x for x in fs if x.endswith('.checkpoint.json'));cpv=json.load(t.extractfile(cp));rows=[json.loads(x) for x in t.extractfile(cp.replace('.checkpoint.json','.jsonl')) if x.strip()]
    assert cpv.get('stopTarget')=='map20-main' and cpv['retryDecay']==8 and cpv['routePrep']=='frontier'
    assert cpv['seedTag'].startswith('economy-discovery') and cpv.get('branchLineage') is None
    trips=[r for r in rows if r['type']=='trip'];assert len(trips)==cpv['trip'] and [r['trip'] for r in trips]==list(range(1,cpv['trip']+1))
    assert all(r.get('routePolicy')=='discovery-frontier' for r in trips)
    s=rows[-1];t=cpv['totals'];g=cpv['game'];earned=sum(x['retainedGear'] for x in trips)
    info=dict(seed=s['seedTag'],accuracy=s['accuracy'],status=s.get('cutoff','unfinished'),map20=bool(s['endgameMainCleared']),regional12=s['finalBossStar']==12,trips=s['trip'],battles=t['battles'],wins=t['wins'],wipes=t.get('wipes',0),questions=t['questions'],correct=t['correct'],clears=t['clears'],level=s['lvs'][0],maxClearedStar=s['reached'],maxBossStar=s['finalBossStar'],gold=g['gold'],battleGrossG=t['lootGold'],shopG=t['shop'],strengthG=t['enhance'],effectsG=t['effects'],habitatG=t['habitat'],claimsG=t['claims'],salesG=t['sales'],drawnGear=t['gearLoot'],bankedGear=earned,gearRetention=earned/t['gearLoot'],dismantled=t['dismantled'],enhancements=t['enhancements'],stoneSpent=sum(v for k,v in t['materialSpend'].items() if k.startswith('enhancement_stone_')),stoneHeld=sum(v for k,v in g['storage']['materials'].items() if k.startswith('enhancement_stone_')),star12StoneHeld=g['storage']['materials'].get('enhancement_stone_star_12',0),jewelSpent=sum(v for k,v in t['materialSpend'].items() if k.startswith('adventure_jewel_')),jewelHeld=sum(v for k,v in g['storage']['materials'].items() if k.startswith('adventure_jewel_')),paidEffects=t['paidEffects'])
    firstBoss12=next((i for i,r in enumerate(trips) if r['finalBossStar']==12),None)
    if firstBoss12 is not None:info['firstRegional12']={'trips':trips[firstBoss12]['trip'],'battles':sum(r['battles'] for r in trips[:firstBoss12+1]),'questions':sum(r['q'] for r in trips[:firstBoss12+1]),'lv':trips[firstBoss12]['lvs'][0]}
    byStar={}
    for star in range(1,13):
        sr=[x for x in trips if x['star']==star]
        if not sr:continue
        gearDrawn=sum(x['drawnGear'] for x in sr);gearBanked=sum(x['retainedGear'] for x in sr)
        byStar[star]=dict(trips=len(sr),wipes=sum(x.get('wiped') is True for x in sr),medianTownGold=statistics.median(x['gold'] for x in sr),gearDrawn=gearDrawn,gearBanked=gearBanked,gearRetention=gearBanked/gearDrawn if gearDrawn else None)
    info['byStar']=byStar;return info
rows=[grab(n) for n in sys.argv[1:]];assert len({r['seed'] for r in rows})==len(rows)
out={'series':rows,'cohorts':{}}
keys=['trips','battles','questions','wipes','gold','battleGrossG','shopG','strengthG','effectsG','drawnGear','bankedGear','gearRetention','dismantled','enhancements','stoneSpent','stoneHeld','star12StoneHeld','jewelSpent','jewelHeld','paidEffects']
for acc in sorted(set(r['accuracy'] for r in rows)):
 cohort=[r for r in rows if r['accuracy']==acc];clears=[r for r in cohort if r['map20']]
 out['cohorts'][acc]={'n':len(cohort),'map20Clears':len(clears),'regional12':sum(r['regional12'] for r in cohort),'censoredOrUnfinished':len(cohort)-len(clears),'statuses':dict(collections.Counter(r['status'] for r in cohort)),'observedMedians':{k:med(cohort,k) for k in keys},'clearOnlyMedians':{k:med(clears,k) for k in keys},'regional12Median':{k:statistics.median(r['firstRegional12'][k] for r in cohort if 'firstRegional12' in r) if any('firstRegional12' in r for r in cohort) else None for k in ['trips','battles','questions','lv']},'byStarMedians':{star:{'n':sum(star in r['byStar'] for r in cohort),**{k:statistics.median(r['byStar'][star][k] for r in cohort if star in r['byStar']) for k in ['trips','wipes','medianTownGold','gearRetention']}} for star in range(1,13) if any(star in r['byStar'] for r in cohort)}}
print(json.dumps(out,ensure_ascii=False,indent=2))
