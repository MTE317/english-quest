"""Paired natural progression; don't compare only the clear cases."""
import argparse
import csv
import gzip
import json
import pathlib

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('baseline',type=pathlib.Path)
p.add_argument('direct',type=pathlib.Path)
args=p.parse_args()
base_sha='d72ae12bc53898cf1679ff156062facdf89f3cbd'
def read(paths):
    for path in sorted(paths):
        with gzip.open(path,'rt') as f:
            j=json.load(f)
        assert j['commit']==base_sha and j['limit']==300
        for policy,g in j['results'].items():
            assert g['rate']==.8 and g['hours']==0
            for r in g['runs']:
                yield (policy,r['seedIndex']),r
base=dict(read(args.baseline.glob('eq12-A-*/*.json.gz')))
alt=dict(read(args.direct.rglob('*.json.gz')))
assert alt,'No paired alternative campaigns'
assert alt.keys()<=base.keys()
output=[]
for key,x in sorted(alt.items()):
    y=base[key]
    assert x['campaignSeed']==y['campaignSeed']
    changes=[z for z in x['step15']['decisions'] if z['skipped']]
    assert x['step15']['variant']=='ready-direct'
    assert all(z['ready'] and z['potion']>0 and z['ether']>0 and z['site']=='map5_sector_zero' for z in changes)
    first=min((z['battle'] for z in changes),default=300)
    N=lambda r:r['naturalAcceptance']
    assert [f for f in N(x)['fights'] if f['battle']<=first]==[f for f in N(y)['fights'] if f['battle']<=first],(key,'predecision baseline differs')
    row=dict(profile=key[0],seed=key[1],direct_decisions=len(changes),planned_detours_skipped=sum(z['planned'] for z in changes),first_skip_after_battle=first if changes else None)
    target='map5_sector_zero'
    for name,r in [('control',y),('direct',x)]:
        f=N(r)['fights']; e=[q for q in f if q['site']==target]
        first_wipe=next((v['battle'] for v in e if v['result']=='lose'),None)
        follow=[v for v in f if first_wipe is not None and v['battle']>first_wipe]
        final=[v for v in e if v['finalBoss']]
        won=next((v['battle'] for v in final if v['result']=='win'),None)
        row.update({name+'_battles':len(f),name+'_questions':sum(v['questions'] for v in f),name+'_wipes':r['wipes'],
            name+'_final_boss_reached':bool(final),name+'_final_boss_kill':won is not None,
            name+'_wipes_in_target':sum(v['result']=='lose' for v in e),
            name+'_first_target_wipe':first_wipe,
            name+'_first_azravel_after_wipe':next((v['battle']-first_wipe for v in final if first_wipe and v['battle']>first_wipe),None),
            name+'_lower_star_fights_after_wipe':sum(v['star']<7 for v in follow),
            name+'_status':'clear' if won else 'censored'})
    output.append(row)
w=csv.DictWriter(__import__('sys').stdout,fieldnames=output[0].keys(),lineterminator='\n')
w.writeheader();w.writerows(output)
