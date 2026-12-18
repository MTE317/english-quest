"""List one-axis trials worth further verification, not an automatic approval."""
from __future__ import annotations
import argparse
import collections
import json
import statistics
from report import read, wilson

def inspect(rows, min_count, regression):
    routes = collections.defaultdict(lambda: collections.defaultdict(dict))
    for r in rows:
        if r.get('role') is None or r.get('gap') not in [0,1,2]:
            continue
        route = (r['star'],r['site'],r['role'])
        arm = r.get('arm')
        factor = r.get('k') if arm in [None,'screen'] else 1 if arm=='baseline' else 'candidate'
        key = tuple(r[x] for x in ('lv','accuracy','gap','policy','seed'))
        if key in routes[route][factor]:
            raise ValueError(f'duplicate trial: {route} {factor} {key}')
        routes[route][factor][key] = r
    for route, options in sorted(routes.items()):
        before = options.get(1,{})
        for factor, after in sorted(options.items(),key=lambda x:str(x[0])):
            if factor==1: continue
            families=collections.defaultdict(list)
            for key in before.keys()&after.keys():
                b,a = before[key],after[key]
                if b['outcome']=='timeout' or a['outcome']=='timeout': continue
                families[key[:4]].append((b,a))
            if not families:continue
            checks=[]
            for (lv,rate,gap,policy),matched in sorted(families.items()):
                n=len(matched)
                old,new=[sum(x[i]['outcome']=='win' for x in matched) for i in range(2)]
                lo,hi=wilson(new,n)
                ok = n>=min_count and (new/n<=.05 if gap==2 else (new-old)/n>=-regression)
                checks.append(dict(level=lv,rate=rate,gap=gap,policy=policy,n=n,old=old,new=new,
                    wilson95=[round(lo,3),round(hi,3)],ok=ok,
                    hpCostMedianDelta=statistics.median(a['hpSpent']-b['hpSpent'] for b,a in matched)))
            axes=set((r['level'],r['rate'],r['gap'],r['policy']) for r in checks)
            complete={x[1] for x in axes}=={80,95} and {x[3] for x in axes}=={'normal','skill'} and len({x[0] for x in axes})>=2 and len(axes)==len({x[0] for x in axes})*12
            separated=any(r['gap']==2 and r['new']<r['old'] for r in checks)
            yield {'star':route[0],'site':route[1],'role':route[2],'factor':factor,
                'complete':complete,'winsPrecheck':complete and separated and all(r['ok'] for r in checks),
                'note':'Requires separate real-path, S-stage and main-hit validation; never deploy from this result alone.',
                'checks':checks}

if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('inputs',nargs='+')
    p.add_argument('--min',type=int,default=12)
    p.add_argument('--regression',type=float,default=.05)
    a=p.parse_args()
    for row in inspect(read(a.inputs),a.min,a.regression):
        print(json.dumps(row,ensure_ascii=False))
