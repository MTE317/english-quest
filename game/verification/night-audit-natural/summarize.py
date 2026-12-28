"""Aggregate complete, durable trip records. Never promote censored campaigns to wins."""
import json
import pathlib
import sys
from collections import Counter, defaultdict
from statistics import median
from math import ceil

def percentile(values,p):
    return sorted(values)[max(0,ceil(len(values)*p)-1)] if values else None

def data_rows(path):
    trips,ending,blocked={},None,None
    for line in path.read_text().splitlines():
        try: r=json.loads(line)
        except json.JSONDecodeError: continue
        if r.get('type')=='trip': trips[r['trip']]=r
        elif r.get('type')=='summary': ending=r
        elif r.get('type')=='blocked': blocked=r
    cp=path.with_suffix('.checkpoint.json')
    if cp.exists():
        checkpoint=json.loads(cp.read_text())
        trips={i:r for i,r in trips.items() if i<=checkpoint['trip']}
    rows=list(trips.values())
    return rows,ending,blocked

def aggregate(path):
    rows,ending,blocked=data_rows(path)
    if not rows:return None
    result={
        'file':path.name,
        'seedTag':rows[0]['seedTag'],
        'accuracyConfigured':rows[0]['accuracy'],
        'effectMode':rows[0].get('effectMode'),
        'recoveryPolicy':rows[-1].get('recoveryPolicy','threshold'),
        'routePrep':rows[-1].get('routePrep','frontier'),
        'branchLineage':rows[-1].get('branchLineage'),
        'status': ('blocked' if blocked else ending.get('cutoff','complete') if ending else 'running_or_interrupted'),
        'tripCount':len(rows),
        'questions':sum(x['q'] for x in rows),
        'correct':sum(x['correct'] for x in rows),
        'battles':sum(x['battles'] for x in rows),
        'wins':sum(x['won'] for x in rows),
        'outcomes':dict(Counter(x['outcome'] for x in rows)),
        'maxEnteredStar':max(x['star'] for x in rows),
        'highestClearedStar':rows[-1]['reached'],
        'highestRegionalBossStar':rows[-1]['finalBossStar'],
        'endgameMainCleared':rows[-1].get('endgameMainCleared',False),
        'lastLv':rows[-1]['lvs'],
        'lastGold':rows[-1]['gold'],
        'introduced':rows[-1]['introduced'],
        'mastered':rows[-1]['mastered'],
        'distinctSeen':rows[-1]['seen'],
        'virtualLearningDays':ceil(sum(x['q'] for x in rows)/180),
        'assumedAnswerMinutesOnly':sum(x['q'] for x in rows)*.5,
        'slotsUsed':dict(Counter(e for row in rows for e in row.get('effects',[]))),
        'entrySlotHistogram':dict(Counter(sum(e!='offense_refresh' for e in row.get('effects',[])) for row in rows)),
        'learningReasons':dict(Counter(k for row in rows for battle in row['diagnostics'] for k,n in battle.get('learning',{}).items() for _ in range(n))),
        'byStar':{},
    }
    lineage=result['branchLineage']
    if lineage:
        post=[r for r in rows if r['trip']>lineage['sourceTrip']]
        result['postFork']={'trips':len(post),'questions':sum(r['q'] for r in post),'battles':sum(r['battles'] for r in post),
            'outcomes':dict(Counter(r['outcome'] for r in post))}
    for key in ('lootGold','spentEffects','awardedXp','awardedAp'):
        result[key]=sum(row.get(key,0) for row in rows)
    result['spentTown']={}
    for row in rows:
        for key,val in row.get('spentTown',{}).items(): result['spentTown'][key]=result['spentTown'].get(key,0)+val
    for star in range(1,13):
        group=[r for r in rows if r['star']==star]
        if not group:
            result['byStar'][star]={'status':'unmeasured'}
            continue
        battles=[b for r in group for b in r.get('diagnostics',[])]
        key_metrics={}
        for role in sorted(set(b['role'] for b in battles)):
            sub=[b for b in battles if b['role']==role]
            key_metrics[role]={'n':len(sub),'wins':sum(b['outcome']=='win' for b in sub),'questions':sum(b['questions'] for b in sub),'qMedian':median(b['questions'] for b in sub),'qP90':percentile([b['questions'] for b in sub],.9),'knockouts':sum(b['knockouts'] for b in sub),'hpSpent':sum(b['hpSpent'] for b in sub),'mpSpent':sum(b['mpSpent'] for b in sub)}
        # Prefix buckets preserve distinct rare/material sinks. Older rows do
        # not have the detailed gross flow fields: report coverage explicitly.
        def category(id):
            for key,prefix in [('equip','equipment_stone_'),('imprint','imprint_stone_'),('jewel','adventure_jewel_'),('luck','star_luck_'),('strength','enhancement_stone_star_')]:
                if id.startswith(prefix):return key
            return 'other'
        flow={}
        for key in ('materialLoot','materialSpend','dismantleMaterials','materialDelta'):
            agg=Counter()
            coverage=sum(key in row for row in group)
            for row in group:
                for id,n in row.get(key,{}).items():agg[category(id)]+=n
            flow[key]={'coveredTrips':coverage,'counts':dict(agg)}
        inventory=Counter()
        for id,n in group[-1]['materials'].items():inventory[category(id)]+=n
        townFlow=Counter()
        for row in group:townFlow.update(row.get('spentTown',{}))
        result['byStar'][star]={
            'status':'observed', 'firstTrip':group[0]['trip'], 'entryLvs':group[0].get('startLvs'),
            'trips':len(group),'outcomes':dict(Counter(r['outcome'] for r in group)),
            'battleCount':len(battles),'wins':sum(r['won'] for r in group),
            'questions':sum(r['q'] for r in group),
            'questionsTripMedian':median(r['q'] for r in group),
            'questionsTripP90':percentile([r['q'] for r in group],.9),
            'lootGold':sum(r.get('lootGold',0) for r in group),
            'effectsGold':sum(r.get('spentEffects',0) for r in group),
            'endGold':group[-1]['gold'],
            'endLvs':group[-1]['lvs'],
            'endWeapon':group[-1]['weapon'],
            'lastMaterialStock':group[-1]['materials'],
            'inventoryByClass':dict(inventory),'materialFlowsByClass':flow,
            'goldNet':sum(r['goldDelta'] for r in group),
            'townFlows':dict(townFlow),
            'awardedXp':sum(r.get('awardedXp',0) for r in group),'awardedAp':sum(r.get('awardedAp',0) for r in group),
            'entrySlotHistogram':dict(Counter(sum(e!='offense_refresh' for e in row.get('effects',[])) for row in group)),
            'equipmentFlows':{k:{'coveredTrips':sum(k in r for r in group),'count':sum(r.get(k,0) for r in group)} for k in ('retainedGear','drawnGear','dismantledGear')},
            'itemUse':dict(Counter(id for row in group for id,n in row.get('itemUse',{}).items() for _ in range(n))),
            'trueWipesKnown':sum(row.get('wiped') is True for row in group),
            'lossesWithUnknownWipeStatus':sum(row['outcome']=='loss' and 'wiped' not in row for row in group),
            'battlesByRole':key_metrics,
        }
    return result

def main():
    paths=list(dict.fromkeys(pathlib.Path(f) for f in sys.argv[1:]))
    reports=[r for p in paths if (r:=aggregate(p)) is not None]
    print(json.dumps(reports,ensure_ascii=False,indent=2))

if __name__=='__main__':main()
