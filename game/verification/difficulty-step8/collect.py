"""Read native campaign artifacts into venture accounting, never double-count pending gold."""
import argparse
from collections import Counter
import csv
import json
from pathlib import Path
from recovery import episodes

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('raw',type=Path)
p.add_argument('out',type=Path)
p.add_argument('runtime')
args=p.parse_args()
supply_kinds={'buyItems','step7Buy'}
craft_kinds={'step7Brew','brew'}
rows=[]
recovery=[]
seen=set()

def sum_maps(data):
    counts=Counter()
    for obj in data:
        counts.update(obj)
    return dict(sorted((key,val) for key,val in counts.items() if val))

def clipped_sum(events, names):
    return sum(-min(0,e.get('gold',0)) for e in events if e['kind'] in names)

def recoveries(events,fights):
    # Gameplay recovery, not a claimed wallet restoration: next win within 10 fights.
    result=[]; end=max((f['battle'] for f in fights),default=0)
    for e in events:
        if e['kind']!='wipe':
            continue
        did_win=any(0<f['battle']-e['battle']<=10 and f['result']=='win' for f in fights)
        result.append((did_win, did_win or end-e['battle']>=10))
    return (sum(row[0] for row in result),sum(row[1] for row in result))

for f in sorted(args.raw.glob('*.json')):
    raw=json.loads(f.read_text())
    assert raw['commit']==args.runtime,(f,raw['commit'])
    for _, cohort in raw['results'].items():
        for trial in cohort['runs']:
            s=trial['step8']; n=trial['naturalAcceptance']; economy=trial['economyStep4']
            ident=s['policy'],cohort['rate'],trial['seedIndex']
            assert ident not in seen,(f,ident)
            seen.add(ident)
            events=economy['events']
            # Native wallet and resource transactions must explain observed state.
            costs=sum(e.get('gold',0) for e in events)
            assert economy['initial']['gold']+costs==economy['final']['gold']==trial['final']['gold'], (f,ident,'wallet reconciliation')
            for key in ('materials','items'):
                counts=sum_maps([economy['initial'][key],*(e.get(key,{}) for e in events)])
                assert counts==sum_maps([economy['final'][key]]), (f,ident,key,'inventory reconciliation')
            gross=sum(e['loot']['battleGold']+e['loot']['bountyGold'] for e in events if e['kind']=='battleRewards')
            settlement=[e['loot'] for e in events if 'bankedGold' in e.get('loot',{})]
            realized=sum(e['bankedGold']+e['lostGold'] for e in settlement)
            assert gross==realized+economy['final']['pending']['gold'], (f,ident,'expedition reward reconciliation')
            recovery.extend(dict(commit=raw['commit'],policy=ident[0],accuracy=ident[1],seed=ident[2],
                                 **event) for event in episodes(trial))
            for star in (*range(1,8),'all'):
                select=lambda row:star=='all' or row['star']==star
                fights=[f for f in n['fights'] if select(f)]
                by=[e for e in events if select(e)]
                losses=[e for e in by if e['kind']=='wipe']
                clear=[e for e in n['clears'] if select(e)]
                settled=[e['loot'] for e in by if 'bankedGold' in e.get('loot',{})]
                earned=[e['loot'] for e in by if e['kind']=='battleRewards']
                cp=economy['checkpoints'].get(str(star),{})
                k_boss=[f for f in fights if f['role']=='boss']
                k_final=[f for f in fights if f['finalBoss']]
                bought=sum(clipped_sum(by,{kind}) for kind in supply_kinds)
                brewed=sum(-min(0,e['gold']) for e in by
                           if e['kind'] in craft_kinds or e['kind'].startswith('brew'))
                lost=sum(e['loot']['lostGold'] for e in losses)
                assert lost>=0
                recovered,eligible=recoveries(by,n['fights'])
                misses={(x['trip'],x['id']) for x in s['misses'] if select(x)}
                jsonc=lambda m:json.dumps(m,ensure_ascii=False,separators=(',',':'),sort_keys=True)
                rows.append(dict(commit=raw['commit'],policy=ident[0],accuracy=ident[1],seed=ident[2],star=star,
                    reached=bool(fights),battleGold=sum(x['battleGold'] for x in earned),
                    bountyGold=sum(x['bountyGold'] for x in earned),bankedGold=sum(x['bankedGold'] for x in settled),
                    startGold=economy['initial']['gold'] if star=='all' else cp.get('entry',{}).get('gold'),
                    bossClearGold=cp.get('lastBossClear',{}).get('gold'),
                    lastTownGold=s.get('walletByStar',{}).get(str(star)),finalGold=trial['final']['gold'] if star=='all' else None,
                    shopGold=bought,alchemyGold=brewed,enhanceGold=clipped_sum(by,{'enhance'}),
                    enchantGold=clipped_sum(by,{'enchant'}),rerollGold=clipped_sum(by,{'reroll'}),
                    guildGold=clipped_sum(by,{'guildInfo'}),guildPurchases=sum(e['kind']=='guildInfo' for e in by),
                    saleGold=sum(max(0,e.get('gold',0)) for e in by if e['kind']=='sellGear'),
                    wipeLostGold=lost,wipes=len(losses),wipesWithWinWithin10=recovered,wipesObserved10=eligible,
                    fights=len(fights),questions=sum(f['questions'] for f in fights),clears=len(clear),
                    bossAttempts=len(k_boss),bossWins=sum(f['result']=='win' for f in k_boss),
                    finalAttempts=len(k_final),finalKills=sum(f['result']=='win' for f in k_final),
                    gearUpdates=sum(x['type']=='equip' and not x['starter'] and (star=='all' or x['visitedMaxStar']==star)
                                    for x in n['gearUpdates']),
                    essentialPurchaseMisses=len(misses),tripsWithEssentialMisses=len({t for t,_ in misses}),
                    materialGross=jsonc(sum_maps(x.get('materials',{}) for x in earned)),
                    materialWipeLoss=jsonc(sum_maps(x['loot']['lostMaterials'] for x in losses)),
                    materialSpent=jsonc(sum_maps({k:-v for k,v in e.get('materials',{}).items() if v<0}
                                                 for e in by if 'bankedGold' not in e.get('loot',{})))))
assert rows,'No valid runs'
args.out.parent.mkdir(parents=True,exist_ok=True)
with args.out.open('w',newline='') as out:
    w=csv.DictWriter(out,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
recovery_path=args.out.with_name(args.out.stem+'-recovery.csv')
recovery_fields=['commit','policy','accuracy','seed','target','starAtWipe','targetStar','firstWipe','clearBattle',
                 'repeatedWipes','lostGold','status','fightsToEnd','questionsToEnd','lowerThanWipe','lowerThanTarget']
with recovery_path.open('w',newline='') as out:
    w=csv.DictWriter(out,fieldnames=recovery_fields);w.writeheader();w.writerows(recovery)
print(f'{len(seen)} trials, {len(rows)} policy/★ rows, {len(recovery)} recovery episodes')
