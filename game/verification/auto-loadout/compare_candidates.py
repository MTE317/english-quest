#!/usr/bin/env python3
"""Fast vs normal candidate paired comparison, same fixtures/seed; no pooling unmatched cases."""
import argparse,json,gzip,statistics as st,math
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--a',nargs='+',required=True);p.add_argument('--b',nargs='+',required=True);args=p.parse_args()
def read(paths):
    rows={}
    for path in paths:
        fn=gzip.open if path.endswith('.gz') else open
        with fn(path,'rt') as f:
            for line in f:
                r=json.loads(line)
                if r['variant']!='new':continue
                k=(r['kind'],r['mode'],r['star'],r['job'],r['profile'],r['locked'],bool(r.get('pressure')),r.get('role'),r.get('site'),r.get('floor'),r.get('accuracy'),r.get('seed'))
                if k in rows and r['kind']=='battle' and rows[k]!=r:raise ValueError(f'duplicate {k}')
                rows[k]=r
    return rows
a,b=read(args.a),read(args.b)
pairs=[(a[k],b[k]) for k in a.keys()&b.keys()]
rec=[(x,y) for x,y in pairs if x['kind']=='recommendation'];bat=[(x,y) for x,y in pairs if x['kind']=='battle']
def mean(rows):return round(st.mean(rows),4) if rows else None
def metrics(rows):
    return {'n':len(rows),'speedA':mean([x['elapsed'] for x,y in rows]),'speedB':mean([y['elapsed'] for x,y in rows]),'cpuA':mean([x['elapsedCpu'] for x,y in rows if 'elapsedCpu'in x]),'cpuB':mean([y['elapsedCpu'] for x,y in rows if 'elapsedCpu'in y]),'meanScoreBoverA':mean([y['scores']['after']/x['scores']['after'] for x,y in rows if x['scores']['after']>0]),'minScoreBoverA':min((y['scores']['after']/x['scores']['after'] for x,y in rows if x['scores']['after']>0),default=None),'newLostSkills':sum(len(set(y['before']['skills']['enabled'])-set(y['after']['skills']['enabled'])) for x,y in rows)}
group={}
for mode,profile,locked in sorted({(x['mode'],x['profile'],x['locked']) for x,y in rec}):
    group['/'.join([mode,profile,str(locked)])]=metrics([(x,y) for x,y in rec if (x['mode'],x['profile'],x['locked'])==(mode,profile,locked)])
assert all(x['enemies']==y['enemies'] for x,y in bat)
print(json.dumps({'recommendationPairs':metrics(rec),'recommendationByMode':group,'battle':{'n':len(bat),'winsA':sum(x['outcome']=='win' for x,y in bat),'winsB':sum(y['outcome']=='win' for x,y in bat),'onlyA':sum(x['outcome']=='win' and y['outcome']!='win' for x,y in bat),'onlyB':sum(y['outcome']=='win' and x['outcome']!='win' for x,y in bat),'questionsA':mean([x['questions'] for x,y in bat]),'questionsB':mean([y['questions'] for x,y in bat]),'incomingA':mean([x['incoming'] for x,y in bat]),'incomingB':mean([y['incoming'] for x,y in bat]),'mpA':mean([x['mpSpent'] for x,y in bat]),'mpB':mean([y['mpSpent'] for x,y in bat])},'unmatchedA':len(a.keys()-b.keys()),'unmatchedB':len(b.keys()-a.keys())},ensure_ascii=False,indent=2))
