#!/usr/bin/env python3
"""Compare current protected search vs verification-only candidate loaded data."""
import argparse, gzip, json, statistics, math
def load(path):
    f=gzip.open(path,'rt',encoding='utf-8') if str(path).endswith('.gz') else open(path,encoding='utf-8')
    with f:return list(map(json.loads,f))
def kind_rare(id):return id.startswith(('craft_rare_','ms_unique_'))
def stats(x):
    a=sorted(x)
    return {'n':len(a),'mean':round(statistics.mean(a),4),'median':round(statistics.median(a),4),'p90':a[math.ceil(len(a)*.9)-1],'min':a[0],'max':a[-1]}
def rows(data,kind):return {(r['site'],r['trial'],r['trip']):r for r in data if r['kind']==kind}
def values(r):
    return dict(uses=r['searchUses'],spent=sum(r['costStock'].values()),grossRare=sum(n for i,n in r['grossStock'].items() if kind_rare(i)),netRare=sum(n for i,n in r['stock'].items() if kind_rare(i)),stock=sum(r['stock'].values()),gold=r['balance']-r['initialGold'],saleRevenue=r['sale']['revenue'],targetReady=int(r['targetAffordable']))
def main():
    p=argparse.ArgumentParser();p.add_argument('--baseline',nargs='+',required=True);p.add_argument('--candidate',nargs='+',required=True);p.add_argument('--out',required=True);a=p.parse_args()
    baseline=[r for x in a.baseline for r in load(x)]
    base=rows(baseline,'checkpoint');bt=rows(baseline,'trip')
    out=[]
    for path in a.candidate:
        raw=load(path);meta=raw[0];assert raw[-1]['kind']=='done'
        policy=meta['options']['candidateCost'];assert policy['verificationOnly']
        cand=rows(raw,'checkpoint');ct=rows(raw,'trip')
        paired=[]
        for key,r in cand.items():
            if r['trip']!=20:continue
            b=base[key]
            assert b['target']==r['target'] and b['targetReq']==r['targetReq'],key
            ready=lambda stream:next((n for n in range(1,21) if stream[(key[0],key[1],n)]['targetAffordable']),None)
            row={'site':key[0],'star':r['star'],'trial':r['trial'],'referenceFirstReady':ready(bt),'candidateFirstReady':ready(ct),'reference':values(b),'candidate':values(r)}
            row['delta']={k:row['candidate'][k]-v for k,v in row['reference'].items()}
            paired.append(row)
        assert len(paired)==12
        out.append({'candidate':policy,'sourceSha':meta['sha'],'trials':len(paired),'rows':paired,'reference':{k:stats([r['reference'][k] for r in paired]) for k in paired[0]['reference']},'candidateMetrics':{k:stats([r['candidate'][k] for r in paired]) for k in paired[0]['candidate']},'delta':{k:stats([r['delta'][k] for r in paired]) for k in paired[0]['delta']}})
    with open(a.out,'w',encoding='utf-8') as f:json.dump(out,f,ensure_ascii=False,indent=2)
if __name__=='__main__':main()
