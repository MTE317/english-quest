#!/usr/bin/env python3
"""Progress only: aggregate the intersection of before/after rows, never as completed matrix."""
import argparse,collections,pathlib,json
from summarize import read,index,pairedrows,write
p=argparse.ArgumentParser();p.add_argument('--before',nargs='+',required=True);p.add_argument('--after',nargs='+',required=True);p.add_argument('--out',required=True);args=p.parse_args()
b=index(read(args.before));a=index(read(args.after));common=set(b)&set(a)
print(json.dumps({'before':len(b),'after':len(a),'paired':len(common),'beforeOnly':len(set(b)-common),'afterOnly':len(set(a)-common),'pairedByStar':dict(collections.Counter(b[k]['star'] for k in common))},ensure_ascii=False))
if common:write(args.out,pairedrows({k:b[k] for k in common},{k:a[k] for k in common}))
