"""Post-wipe milestones and combat/expedition tempo from unchanged native runs."""
import argparse
import collections
import csv
import gzip
import importlib.util
import json
import math
import pathlib
import statistics

spec=importlib.util.spec_from_file_location('step8_recovery',pathlib.Path(__file__).resolve().parent.parent/'difficulty-step8/recovery.py')
recovery=importlib.util.module_from_spec(spec)
spec.loader.exec_module(recovery)
BASE='d72ae12bc53898cf1679ff156062facdf89f3cbd'
def summarize(vals):
    s=sorted(v for v in vals if v is not None)
    return (len(s),statistics.median(s),s[math.ceil(len(s)*.9)-1]) if s else (0,None,None)

def write(path, rows):
    assert rows,path
    with path.open('w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def wallet(trial):
    econ=trial['economyStep4']
    gold=econ['initial']['gold']; pending=0
    stock=collections.Counter(econ['initial']['items'])
    for event in econ['events']:
        gold+=event.get('gold',0)
        items=event.get('items',{})
        stock.update(items)
        assert all(v>=0 for v in stock.values()),(event,stock)
        if event['kind']=='battleRewards':
            pending+=event['loot']['battleGold']+event['loot']['bountyGold']
        elif event['kind'] in ('return','feather','wipe'):
            loot=event['loot']
            assert pending==loot['bankedGold']+loot['lostGold'],(event,pending)
            pending=0
        yield event,gold-pending,stock.copy()
    assert gold==econ['final']['gold'];assert pending==econ['final']['pending']['gold']
    assert +stock==collections.Counter(econ['final']['items'])

def burden(trial, policy, seed, prices):
    n=trial['naturalAcceptance']
    fights=n['fights']
    states=list(wallet(trial))
    rows=[]
    for episode in recovery.episodes(trial):
        first=episode['firstWipe']; target=episode['target']; completed=episode['clearBattle'] is not None
        last=episode['clearBattle'] if completed else fights[-1]['battle']
        anchor,(orig,bank,stock)=next((i,r) for i,r in enumerate(states) if r[0]['kind']=='wipe' and r[0]['battle']==first)
        transitions=[(e,g,s) for e,g,s in states[anchor+1:] if e['battle']<=last]
        def need(s):
            return sum(cost for key,cost in prices.items() if not s[key])
        ready=first if bank>=need(stock) else next((e['battle'] for e,g,s in transitions if g>=need(s)),None)
        actual=next((e['battle'] for e,g,s in transitions if e['kind']=='buyItems' and e['items'].get('ether',0)>0),None)
        first_depart=next((f for f in fights if f['battle']>first and f['trip']>orig['trip']),None)
        try_again=next((f for f in fights if target and f['site']==target and f['battle']>first and f['trip']>orig['trip']),None)
        boss_try=next((f for f in fights if target and f['site']==target and f['battle']>first and f['role'] in ('midboss','boss')),None)
        final_try=next((f for f in fights if target and f['site']==target and f['battle']>first and f['finalBoss']),None)
        q=lambda until:None if until is None else sum(f['questions'] for f in fights if first<f['battle']<=until)
        since=lambda until:None if until is None else until-first
        def prev(f):
            return None if not f or f['battle']>last else f['battle']-1
        starter=prev(first_depart); retry=prev(try_again); boss=prev(boss_try)
        prior=fights[first-1]
        assert prior['battle']==first and prior['result']=='lose'
        spend=collections.Counter()
        for e,g,s in transitions:
            if e['kind'] in ('buyItems','step7Brew','enhance','reroll','enchant','guildInfo','develop','sellGear'):
                spend[e['kind']]+=e.get('gold',0)
        new_gear=[ev for ev in n['gearUpdates'] if first<=ev['battle']<=(retry if retry is not None else last)]
        restore=n['fights'][starter] if starter is not None else None
        rows.append(dict(policy=policy,seed=seed,wipe_star=orig['star'],target_star=episode['targetStar'],
            target=target,site=orig['site'],first_wipe=first,status=episode['status'],
            loss_g=orig['loot']['lostGold'],loss_gear=orig['loot']['lostGear'],loss_material_units=sum(orig['loot']['lostMaterials'].values()),
            banked_after=bank,ether_after=stock['ether'],hp_potion_after=stock['potion'],
            hp_mp_full_next_departure=None if not restore else all(h==mh and m==mm for h,m,mh,mm in restore['before']),
            min_supply_fights=since(ready),min_supply_questions=q(ready),ether_buy_fights=since(actual),ether_buy_questions=q(actual),
            next_departure_fights=since(starter),next_departure_questions=q(starter),target_retry_fights=since(retry),
            target_retry_questions=q(retry),target_boss_arrive_fights=since(boss),target_boss_arrive_questions=q(boss), target_final_arrive_fights=since(prev(final_try)),target_final_arrive_questions=q(prev(final_try)),
            target_clear_fights=episode['fightsToEnd'] if completed else None,target_clear_questions=episode['questionsToEnd'] if completed else None,
            observed_followup_fights=episode['fightsToEnd'],observed_followup_questions=episode['questionsToEnd'],
            lower_star_fights=episode['lowerThanWipe'],repeated_wipes=episode['repeatedWipes'],
            spent_supply_g=-spend['buyItems'],spent_alchemy_g=-spend['step7Brew'],spent_upgrade_g=-spend['enhance'],
            spent_enchant_g=-spend['reroll']-spend['enchant'],gear_sales_g=spend['sellGear'],
            equip_updates_before_retry=sum(e['type']=='equip' for e in new_gear),
            enhances_before_retry=sum(e['type']=='enhance' for e in new_gear),
            member_ko_at_wipe_start=sum(h<=0 for h,mp,mh,mm in prior['before']),
            median_hp_frac_at_wipe_start=statistics.median(h/mh for h,mp,mh,mm in prior['before']),
            median_mp_frac_at_wipe_start=statistics.median(mp/mm for h,mp,mh,mm in prior['before'])))
    return rows

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('raw_root',type=pathlib.Path)
    p.add_argument('output',type=pathlib.Path)
    p.add_argument('--potion',type=int,default=150)
    p.add_argument('--ether',type=int,default=600)
    args=p.parse_args(); args.output.mkdir(parents=True,exist_ok=True)
    results, battles, expeditions, stars = [],[],[],[]
    campaigns=set()
    for file in sorted(args.raw_root.glob('eq12-A-*/*.json.gz')):
        source=json.load(gzip.open(file,'rt'))
        assert source['commit']==BASE,(file,source['commit'])
        for policy,group in source['results'].items():
            assert group['rate']==.8 and group['hours']==0
            for run in group['runs']:
                seed=run['seedIndex']
                assert (policy,seed) not in campaigns
                campaigns.add((policy,seed))
                results.extend(burden(run,policy,seed,{'potion':args.potion,'ether':args.ether}))
                fights=run['naturalAcceptance']['fights']
                byTrip=collections.defaultdict(list)
                for f in fights:
                    byTrip[f['trip']].append(f)
                    battles.append(dict(policy=policy,seed=seed,
                        **{k:f[k] for k in ('star','site','trip','role','result','rounds','questions')}))
                for route in run['route']:
                    ff=byTrip.pop(route['trip'],[])
                    if not ff:continue
                    expeditions.append(dict(policy=policy,seed=seed,star=route.get('targetStar') or max(f['star'] for f in ff),
                        target=route['target'],result=route.get('result','open'),n=len(ff),questions=sum(f['questions'] for f in ff)))
                assert not byTrip,(policy,seed,byTrip.keys())
                for star in {f['star'] for f in fights}:
                    ff=[f for f in fights if f['star']==star]
                    outcome=any(c['star']==star for c in run['naturalAcceptance']['clears'])
                    stars.append(dict(policy=policy,seed=seed,star=star,raw_site_clear=outcome,fights=len(ff),wipes=sum(f['result']=='lose' for f in ff),
                        questions=sum(f['questions'] for f in ff),trips=len({f['trip'] for f in ff})))
    assert len(campaigns)==18,campaigns
    write(args.output/'recovery-episodes.csv',results)
    for name,data,keys,mets in [
      ('battle-tempo',battles,('star','role'),('rounds','questions')),
      ('site-tempo',battles,('star','site','role'),('rounds','questions')),
      ('expedition-tempo',expeditions,('star','result'),('n','questions')),
      ('star-burden',stars,('star','policy'),('fights','questions','trips','wipes')),
      ('recovery-by-star',results,('wipe_star','policy'),('min_supply_fights','min_supply_questions','next_departure_fights',
        'target_retry_fights','target_retry_questions','target_boss_arrive_fights','target_boss_arrive_questions','target_final_arrive_fights','target_final_arrive_questions','target_clear_fights',
        'target_clear_questions','observed_followup_fights','loss_g','loss_material_units','loss_gear','banked_after','ether_after','repeated_wipes')),
      ('recovery-by-site',results,('wipe_star','target'),('min_supply_fights','next_departure_fights','target_retry_fights','target_boss_arrive_fights','target_final_arrive_fights','target_final_arrive_questions',
         'target_clear_fights','target_clear_questions','observed_followup_fights','repeated_wipes'))]:
        groups=collections.defaultdict(list)
        for row in data:groups[tuple(row[k] for k in keys)].append(row)
        output=[]
        for key,group in sorted(groups.items(),key=lambda pair:tuple('' if x is None else str(x) for x in pair[0])):
            s=dict(zip(keys,key));s['rows']=len(group)
            s['series']=len({(r['policy'],r['seed']) for r in group})
            s['wins_or_target_clears']=sum(r.get('status')=='cleared' or r.get('result')=='win' or bool(r.get('raw_site_clear')) for r in group)
            for metric in mets:
                count,p50,p90=summarize([r[metric] for r in group])
                s.update({metric+'_observed':count,metric+'_p50':p50,metric+'_p90':p90})
            output.append(s)
        write(args.output/(name+'.csv'),output)
    print(f'{len(campaigns)} series; {len(battles)} fights; {len(expeditions)} expeditions; {len(results)} target recovery episodes')

if __name__=='__main__':
    main()
