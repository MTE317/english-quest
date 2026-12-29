#!/usr/bin/env python3
"""Compare matched stone-only role allocations against no-stone in the same party."""
import argparse,collections
from summarize import read,key,index,pairedrows,write
p=argparse.ArgumentParser();p.add_argument('--input',nargs='+',required=True);p.add_argument('--out',required=True);args=p.parse_args()
a=read(args.input);groups=collections.defaultdict(list)
for r in a:groups[r['mode']].append(r)
assert groups['none'],'No none-stone controls'
results=[]
for mode,rows in groups.items():
    if mode=='none':continue
    control=index([{**r,'mode':mode} for r in groups['none']]);candidate=index(rows)
    if set(control)!=set(candidate):raise ValueError(f'Incomplete paired role: {mode}')
    results.extend(pairedrows(control,candidate))
write(args.out,results)
