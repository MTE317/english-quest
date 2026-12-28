#!/usr/bin/env python3
"""Aggregate only durable earned trip rows. No inference of independent forks."""
import json, tarfile, pathlib, collections, statistics, argparse
p=argparse.ArgumentParser();p.add_argument('archives',nargs='+');a=p.parse_args()
rows_by_case={}; result=[]
def runs(rows):
    return dict(collections.Counter(r['outcome'] for r in rows))
def material_sum(rows,prefix,key='materialSpend'):
    return sum(n for r in rows for k,n in r.get(key,{}).items() if k.startswith(prefix))
def aggregate(rows):
    if not rows:return {}
    q=sum(r['q'] for r in rows); correct=sum(r['correct'] for r in rows); draw=sum(r['drawnGear'] for r in rows);ret=sum(r['retainedGear'] for r in rows)
    return dict(trips=len(rows),outcomes=runs(rows),actualWipes=sum(r.get('wiped') is True for r in rows),
      battles=sum(r['battles'] for r in rows),wins=sum(r['won'] for r in rows),questions=q,correct=correct,
      entryLv=rows[0]['startLvs'],lastLv=rows[-1]['lvs'],enteredStar=max(r['star'] for r in rows),clearStar=rows[-1]['reached'],bossStar=rows[-1]['finalBossStar'],
      startGold=rows[0]['startGold'],endGold=rows[-1]['gold'],medianTownGold=statistics.median(r['gold'] for r in rows),minTownGold=min(r['gold'] for r in rows),
      grossBattleGold=sum(r['lootGold'] for r in rows),townOperations={k:sum(r['spentTown'][k] for r in rows) for k in rows[0]['spentTown']},
      paidEffectGold=sum(r['spentEffects'] for r in rows),effectCounts=dict(collections.Counter(k for r in rows for k in r['effects'])),
      grossAwardedPartyXp=sum(r['awardedXp'] for r in rows),grossAwardedPartyAp=sum(r['awardedAp'] for r in rows),
      gearDrawn=draw,gearBanked=ret,gearRetention=(ret/draw if draw else None),gearDismantled=sum(r['dismantledGear'] for r in rows),
      materialSpent={prefix:material_sum(rows,prefix) for prefix in ('adventure_jewel_','enhancement_stone_','equipment_stone_','imprint_stone_','star_luck_')},
      lastMaterialHeld={prefix:sum(n for k,n in rows[-1]['materials'].items() if k.startswith(prefix)) for prefix in ('adventure_jewel_','enhancement_stone_','equipment_stone_','imprint_stone_','star_luck_')},
      itemUse=dict(collections.Counter(k for r in rows for k,n in r.get('itemUse',{}).items() for _ in range(n))),
      discoveredFirst=rows[0]['discovered'],discoveredLast=rows[-1]['discovered'],regionsFirst=rows[0]['regions'],regionsLast=rows[-1]['regions'])
for name in a.archives:
    with tarfile.open(name,'r:gz') as t:
        files=t.getnames(); cp_path=next(n for n in files if n.endswith('.checkpoint.json'));jr=cp_path.replace('.checkpoint.json','.jsonl')
        cp=json.load(t.extractfile(cp_path)); data=[json.loads(l) for l in t.extractfile(jr) if l.strip()]
        rows=[r for r in data if r['type']=='trip' and r['trip']<=cp['trip']]
        assert [r['trip'] for r in rows]==list(range(1,cp['trip']+1))
        exitfile=cp_path.replace('.checkpoint.json','.exit')
        code=t.extractfile(exitfile).read().decode().strip() if exitfile in files else None
    key=pathlib.Path(name).name
    fork=key.startswith('discovery-retry8-')
    report=dict(archive=key,seed=cp['seedTag'],accuracy=cp['accuracy'],sourceTrip=303 if fork else None,dependentFork=fork,
        route=cp['routePrep'],target=cp.get('stopTarget','first-regional-12'),exit=code,stop=('intentional_stalled_cutoff' if code=='130' else next((r.get('cutoff') for r in reversed(data) if r['type']=='summary'),'unfinished')),
        full=aggregate(rows),byStar={},last60=aggregate(rows[-60:]))
    for star in range(1,13):
        group=[r for r in rows if r['star']==star]
        if not group:continue
        r=group[0]; preceding=rows[:r['trip']-1]
        report['byStar'][star]=dict(firstEntryTrip=r['trip'],previousBattles=sum(x['battles'] for x in preceding),previousQuestions=sum(x['q'] for x in preceding),firstOutcome=r['outcome'],firstWeapons=r['startWeaponStars'],**aggregate(group))
    if fork:
        report['postFork']=aggregate(rows[303:318])
        report['postFork']['baselineDiscovered']=rows[302]['discovered'];report['postFork']['baselineRegions']=rows[302]['regions'];report['postFork']['baselineClearStar']=rows[302]['reached']
    elif cp['seedTag'].startswith('economy-frontier') and cp['trip']>=318:
        report['matchedControl303to318']=aggregate(rows[303:318])
        report['matchedControl303to318']['baselineDiscovered']=rows[302]['discovered'];report['matchedControl303to318']['baselineRegions']=rows[302]['regions'];report['matchedControl303to318']['baselineClearStar']=rows[302]['reached']
    result.append(report)
print(json.dumps(result,indent=2,ensure_ascii=False))
