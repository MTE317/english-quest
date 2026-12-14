"""Reconcile every trip; battle-location star and settlement star are separate."""
from collections import Counter, defaultdict
import csv
import gzip
import json
from pathlib import Path
import sys

rows=defaultdict(Counter)
sample=0
for f in sorted(Path(sys.argv[1]).glob('eq12-A-*/*.json.gz')):
    with gzip.open(f,'rt') as doc: raw=json.load(doc)
    for group in raw['results'].values():
        for run in group['runs']:
            sample+=1
            eco=run['economyStep4']
            feather=eco['initial']['items'].get('return_feather',0)
            pending=defaultdict(Counter)
            for e in eco['events']:
                k,s,t=e['kind'],e['star'],e['trip']
                s=int(s)
                was=feather
                delta=e.get('items',{}).get('return_feather',0)
                feather+=delta
                assert feather>=0
                if delta>0:
                    rows[s]['feathers_acquired']+=delta
                if k=='battleRewards':
                    gear=e['loot']['gear']
                    rows[s]['battle_location_rolled_gear']+=gear
                    pending[t][s]+=gear
                if k in ('return','feather','wipe'):
                    won,lost=(e['loot'][x] for x in ('keptGear','lostGear'))
                    p=pending.pop(t,Counter())
                    assert sum(p.values())==won+lost
                    rows[s][k+'_trips']+=1
                    rows[s][k+'_bag_banked']+=won
                    rows[s][k+'_bag_lost']+=lost
                    rows[s][k+'_same_star_bag']+=p[s]
                    if k=='wipe':
                        rows[s]['wipe_had_feather']+=bool(was)
                        rows[s]['wipe_had_feather_bag_lost']+=lost if was else 0
                        rows[s]['wipe_had_feather_same_star_bag_lost']+=p[s] if was else 0
            for t,p in pending.items():
                for star,count in p.items():rows[star]['open_bag_gear_by_battle_star']+=count
assert sample==18
keys=sorted({k for r in rows.values() for k in r})
writer=csv.writer(sys.stdout,lineterminator='\n')
writer.writerow(['star',*keys])
for s,r in sorted(rows.items()):writer.writerow([s,*(r[k] for k in keys)])
