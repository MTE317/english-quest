"""Compare six current-main native replays to exact matching STEP12 A archives."""
import csv
import gzip
import json
import sys
from pathlib import Path

def parse(files):
    rows={}
    for path in files:
        with gzip.open(path,'rt') as f:d=json.load(f)
        for profile,g in d['results'].items():
            assert g['rate']==.8 and g['hours']==0 and d['limit']==300
            for r in g['runs']:
                key=(profile,r['seedIndex'])
                assert key not in rows
                rows[key]=(d['commit'],r)
    return rows

native=parse(sorted(Path(sys.argv[1]).glob('*.json.gz')))
baseline=parse(sorted(Path(sys.argv[2]).glob('eq12-A-*/*.json.gz')))
keys={(p,s) for p in ('beginner','standard','expert') for s in (1,401)}
assert set(native)==keys and keys<=set(baseline)
rows=[]
for profile,seed in sorted(keys):
    commit_old,old=baseline[(profile,seed)]
    commit_new,new=native[(profile,seed)]
    assert old['campaignSeed']==new['campaignSeed']
    assert commit_old!=commit_new
    onset=next((a['battle'] for a,b in zip(old['naturalAcceptance']['fights'],new['naturalAcceptance']['fights'])
        if any(a[k]!=b[k] for k in ('site','result','foes','questions','rounds','after'))),None)
    win=lambda x:any(b['finalBoss'] and b['result']=='win' for b in x['naturalAcceptance']['fights'])
    row=dict(profile=profile,seed=seed,commit_before=commit_old,commit_after=commit_new,
             first_divergent_fight=onset,final_before=win(old),final_after=win(new),
             stars_before=';'.join(sorted(old['naturalAcceptance']['arrival'])),stars_after=';'.join(sorted(new['naturalAcceptance']['arrival'])),
             fighters_before=len(old['economyStep4']['final']['members']),fighters_after=len(new['economyStep4']['final']['members']))
    for key in ('battles','asked','wipes'):
        row[key+'_before']=old[key];row[key+'_after']=new[key];row[key+'_delta']=new[key]-old[key]
    row['gold_before']=old['economyStep4']['final']['gold'];row['gold_after']=new['economyStep4']['final']['gold']
    row['ap_before']=sum(old['economyStep4']['final']['ap']);row['ap_after']=sum(new['economyStep4']['final']['ap'])
    row['gear_updates_before']=sum(x['type']=='equip' for x in old['naturalAcceptance']['gearUpdates'])
    row['gear_updates_after']=sum(x['type']=='equip' for x in new['naturalAcceptance']['gearUpdates'])
    rows.append(row)
w=csv.DictWriter(sys.stdout,fieldnames=list(rows[0]),lineterminator='\n')
w.writeheader();w.writerows(rows)
