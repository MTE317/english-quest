#!/usr/bin/env python3
"""Aggregate native battle probes and compare exact paired cases. No inference from missing strata."""
import argparse, collections, csv, gzip, json, math, pathlib, statistics

def read(paths):
    data=[]
    for path in paths:
        op=gzip.open if path.endswith('.gz') else open
        with op(path,'rt',encoding='utf8') as f:
            for line in f:
                if line.strip(): data.append(json.loads(line))
    return data

def key(r):
    return tuple(r[k] for k in ['star','role','mode','accuracy','site','floor','seed'])

def index(rows):
    d={}
    for r in rows:
        k=key(r)
        if k in d: raise ValueError(f'Duplicate case {k}')
        d[k]=r
    return d

def wilson(w,n):
    if n<=0:return ('','')
    p=w/n;z=1.95996398454;den=1+z*z/n
    a=(p+z*z/(2*n))/den;narrow=z*math.sqrt((p*(1-p)+z*z/(4*n))/n)/den
    return (max(0,a-narrow),min(1,a+narrow))

metrics=['rounds','questions','incoming','incomingEnemy','hpSpent','mpSpent','enemyActions','blocked','knockouts','itemsUsed','outgoing']
def summarize(rows):
    n=len(rows);w=sum(r['outcome']=='win' for r in rows)
    lo,hi=wilson(w,n)
    result=dict(n=n,wins=w,losses=sum(r['outcome']=='loss' for r in rows),timeouts=sum(r['outcome']=='timeout' for r in rows),winRate=w/n if n else '',wilsonLo=lo,wilsonHi=hi)
    for m in metrics: result['mean_'+m]=statistics.mean(r[m] for r in rows) if n else ''
    result['actualAccuracy']=sum(r['correct'] for r in rows)/max(1,sum(r['questions'] for r in rows)) if n else ''
    return result

def groups(rows):
    g=collections.defaultdict(list)
    for r in rows:
        g[tuple(r[k] for k in ['star','role','mode','accuracy'])].append(r)
        # pooled across stars but not different role/accuracy
        g[('all',r['role'],r['mode'],r['accuracy'])].append(r)
        # pooled across role within a star, not accuracy
        g[(r['star'],'all',r['mode'],r['accuracy'])].append(r)
        g[('all','all',r['mode'],r['accuracy'])].append(r)
    return g

def statrows(rows):
    for group,rs in groups(rows).items():
        yield dict(zip(['star','role','mode','accuracy'],group))|summarize(rs)

def pairedrows(b,a):
    for group,rs in groups(b.values()).items():
        post=[a[key(r)] for r in rs]; before=[b[key(r)] for r in rs]
        # Ensure same encounter seeds & actual formation; mismatches invalidate a paired interpretation.
        mismatches=sum(r['enemies']!=s['enemies'] or r['formation']!=s['formation'] for r,s in zip(before,post))
        if mismatches: raise ValueError((group,'formation mismatch',mismatches))
        wins_lost=sum(r['outcome']=='win' and s['outcome']!='win' for r,s in zip(before,post))
        wins_gained=sum(r['outcome']!='win' and s['outcome']=='win' for r,s in zip(before,post))
        out=dict(zip(['star','role','mode','accuracy'],group))|{'wins_lost':wins_lost,'wins_gained':wins_gained}
        for label,seq in [('before',before),('after',post)]:
            out.update({f'{label}_{k}':v for k,v in summarize(seq).items()})
        for m in metrics: out['delta_'+m]=statistics.mean(s[m]-r[m] for r,s in zip(before,post))
        out['delta_winRate']=(wins_gained-wins_lost)/len(rs)
        yield out

def write(path,rows):
    rows=list(rows)
    if not rows:raise ValueError('No rows')
    def sortkey(r):return (99 if r['star']=='all' else int(r['star']),r['role'],r['mode'],-r['accuracy'])
    rows.sort(key=sortkey)
    with open(path,'w',newline='',encoding='utf8') as f:
        w=csv.DictWriter(f,fieldnames=rows[0].keys(),lineterminator="\n");w.writeheader();w.writerows(rows)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--before',nargs='+',required=True);p.add_argument('--after',nargs='+');p.add_argument('--out',required=True);args=p.parse_args()
    b=index(read(args.before)); print('before',len(b),collections.Counter(r['outcome'] for r in b.values()))
    target=pathlib.Path(args.out);target.mkdir(parents=True,exist_ok=True)
    write(target/'before-summary.csv',statrows(b.values()))
    if args.after:
        a=index(read(args.after));print('after',len(a),collections.Counter(r['outcome'] for r in a.values()))
        missing=set(b)-set(a);extra=set(a)-set(b)
        if missing or extra: raise ValueError(f'Case sets differ: missing {len(missing)}, extra {len(extra)}')
        write(target/'paired-summary.csv',pairedrows(b,a));write(target/'after-summary.csv',statrows(a.values()))
