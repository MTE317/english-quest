import csv,json,statistics,sys,hashlib
from pathlib import Path
run=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/eq-magic-b7-80')
parsed=[]
for line in (run/'natural80.jsonl').read_text().splitlines():
 try: parsed.append(json.loads(line))
 except json.JSONDecodeError: continue
trips=[x for x in parsed if x.get('type')=='trip']
final=next((x for x in reversed(parsed) if x.get('type')=='summary'),None)
assert trips
assert all(x['trip']==i+1 for i,x in enumerate(trips))
cp=json.loads((run/'checkpoint.json').read_text())
assert cp['trip']>=trips[-1]['trip']
def loss_residual(x):
 t=x['spentTown']
 return x['lootGold']+t['sales']+t['claims']-t['shop']-t['habitat']-t['enhance']-t['magicSpend']-x['spentEffects']-x['goldDelta']
def core_total(rows,key):
 return {band:sum(x[key].get('ms_core_'+band,0) for x in rows) for band in ['low','mid','high']}
metrics=[]
for star in range(1,13):
 rows=[x for x in trips if x['star']==star]
 tx=[x['spentTown'] for x in rows]
 # policy-specific progression only; no extrapolation of unvisited stars.
 metrics.append({'star':star,'trips':len(rows),'clears':sum(x['outcome']=='clear' for x in rows),'retreats':sum(x['outcome']=='retreat' for x in rows),'losses':sum(x['outcome']=='loss' for x in rows),
                 'battles':sum(x['battles'] for x in rows),'wins':sum(x['won'] for x in rows),'questions':sum(x['q'] for x in rows),'correct':sum(x['correct'] for x in rows),
                 'median_q_per_trip':statistics.median([x['q'] for x in rows]) if rows else None,
                 'drawnGear':sum(x['drawnGear'] for x in rows),'retainedGear':sum(x['retainedGear'] for x in rows),
                 'earnedGoldField':sum(x['lootGold'] for x in rows),'spentShop':sum(t.get('shop',0) for t in tx),'spentHabitat':sum(t.get('habitat',0) for t in tx),
                 'soldGearGold':sum(t.get('sales',0) for t in tx),'claimsGold':sum(t.get('claims',0) for t in tx),'wipedGoldResidual':sum(loss_residual(x) for x in rows),'netGoldDelta':sum(x['goldDelta'] for x in rows),'coreLoot':core_total(rows,'materialLoot'),'coreSpend':core_total(rows,'materialSpend'),'magicSpend':sum(t.get('magicSpend',0) for t in tx),'magicCrafted':sum(t.get('magicCrafted',0) for t in tx),
                 'end_lvs':rows[-1]['lvs'] if rows else None,'last_recordedGold':rows[-1]['gold'] if rows else None,
                })
last=trips[-1]
with (run/'star-summary.csv').open('w') as f:
 w=csv.DictWriter(f,fieldnames=metrics[0].keys());w.writeheader();w.writerows(metrics)
all_sums={key:sum(m[key] for m in metrics) for key in ['trips','clears','retreats','losses','battles','wins','questions','correct','drawnGear','retainedGear','earnedGoldField','spentShop','spentHabitat','soldGearGold','claimsGold','wipedGoldResidual','netGoldDelta','magicSpend','magicCrafted']}
result={'baselineSHA':last['baselineSHA'],'runnerSHA':last['runnerSHA'],'seedTag':last['seedTag'],'profile':last['profile'],'accuracy':last['accuracy'],'effectMode':last['effectMode'],
        'checkpointTrip':cp['trip'],'terminalSummaryPresent':final is not None,'cutoff':final.get('cutoff') if final else 'running_or_interrupted',
        'totals':all_sums,'observedAccuracy':all_sums['correct']/all_sums['questions'],'maxAttemptedStar':max(x['star'] for x in trips),'highestClearedStar':max((x['star'] for x in trips if x['outcome']=='clear'),default=0),
        'finalBossStar':last['finalBossStar'],'endgameMainCleared':last['endgameMainCleared'],'endStatus':{k:last[k] for k in ['lvs','gold','weapon','materials','introduced','mastered','discovered','regions']},
        'starMetrics':metrics,'notAttemptedStars':[m['star'] for m in metrics if not m['trips']],
        'coreLoot':core_total(trips,'materialLoot'),'coreSpend':core_total(trips,'materialSpend'),'goldAccountingResidualOnlyOnLoss':all(not loss_residual(x) or x['outcome']=='loss' for x in trips),
        'limitations':'Single independent seed, standard policy, no extra effects or free resources. At most one earned common low stone per trip, no dedicated/mid/high crafting policy; stars and endgame that were not visited are unmeasured. No population win-rate estimate.','reproduce':(run/'command.txt').read_text().strip()}
if final: result['officialRunnerTotals']=final['totals']
if cp['trip']==last['trip']:result['checkpointStoneState']=cp['game'].get('magicStoneV1',{}).get('instances',[])
(run/'summary.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
print(json.dumps({k:result[k] for k in ['cutoff','totals','observedAccuracy','maxAttemptedStar','highestClearedStar','finalBossStar','notAttemptedStars']},ensure_ascii=False))
