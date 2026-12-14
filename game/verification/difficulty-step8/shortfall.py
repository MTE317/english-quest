"""Trace observed zero-stock failures to the exact gold quote and next actual purchase."""
import argparse
import csv
import json
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('raw',type=Path)
p.add_argument('out',type=Path)
p.add_argument('runtime')
args=p.parse_args()
fields=('policy','accuracy','seed','star','trip','battle','item','gold','price',
        'shortfall','sameTripWipeLoss','sameTripDevelopSpend','sameTripOtherSupplySpend',
        'nextShopPurchaseBattle','fightsAfterMiss','censored','finalDefeated')
seen=set()
with args.out.open('w',newline='') as f:
    wr=csv.DictWriter(f,fieldnames=fields,lineterminator='\n')
    wr.writeheader()
    for path in sorted(args.raw.glob('*.json')):
        raw=json.loads(path.read_text())
        assert raw['commit']==args.runtime,(path,raw['commit'])
        for c in raw['results'].values():
            for trial in c['runs']:
                diag=trial['step8']
                events=trial['economyStep4']['events']
                for m in diag['misses']:
                    item=m['id']
                    key=diag['policy'],c['rate'],trial['seedIndex'],m['trip'],item
                    assert key not in seen and 0<=m['gold']<m['price'], (path,key,m)
                    seen.add(key)
                    at=(m['trip'],m['battle'])
                    same=[e for e in events if e['trip']==m['trip'] and e['battle']<=m['battle']]
                    def spend(kind):return sum(-min(0,e.get('gold',0)) for e in same if e['kind']==kind)
                    first=next((e for e in events if (e['trip'],e['battle'])>at and e['kind'] in {'buyItems','step7Buy'} and e.get('items',{}).get(item,0)>0),None)
                    outcome=trial['naturalAcceptance']['fights']
                    wr.writerow(dict(policy=diag['policy'],accuracy=c['rate'],seed=trial['seedIndex'],
                        star=m['star'],trip=m['trip'],battle=m['battle'],item=item,gold=m['gold'],price=m['price'],
                        shortfall=m['price']-m['gold'],sameTripWipeLoss=sum(e['loot']['lostGold'] for e in same if e['kind']=='wipe'),
                        sameTripDevelopSpend=spend('develop'),sameTripOtherSupplySpend=spend('buyItems')+spend('step7Buy'),
                        nextShopPurchaseBattle=first['battle'] if first else '',fightsAfterMiss=(first['battle'] if first else trial['battles'])-m['battle'],
                        censored=first is None,finalDefeated=any(x['finalBoss'] and x['result']=='win' for x in outcome)))
print(f'{len(seen)} observed zero-stock shortfalls')
