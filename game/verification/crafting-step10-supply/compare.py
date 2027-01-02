#!/usr/bin/env python3
"""Compare exact native conditional outcomes across source revisions, ignoring
wall-clock runtime and metadata; no reweighting or seed substitution."""
import argparse, collections, gzip, hashlib, json, pathlib
def source(paths):
    out={}; meta=[];done=[]
    for path in paths:
        f=gzip.open(path,'rt',encoding='utf-8') if path.endswith('.gz') else open(path,encoding='utf-8')
        with f:
            for row in map(json.loads,f):
                if row['kind']=='meta':meta.append(row);continue
                if row['kind']=='done':done.append(row);continue
                assert row['kind'] in ('trip','checkpoint')
                row.setdefault('targetPolicy','ordinary');row.pop('ms',None)
                key=tuple(row[k] for k in ('kind','site','trial','arm','targetPolicy','trip'))
                assert key not in out,key
                out[key]=row
    assert len(meta)==len(done)==len(paths)
    assert sum(r['totalTrips'] for r in done)==sum(k[0]=='trip' for k in out)
    return out,meta,done
def digest(rows):
    h=hashlib.sha256()
    for k,r in sorted(rows.items()):
        h.update((json.dumps(r,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n').encode())
    return h.hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument('--before',nargs='+',required=True);p.add_argument('--after',nargs='+',required=True);p.add_argument('--out',required=True);a=p.parse_args()
    x,xmeta,xdone=source(a.before);y,ymeta,ydone=source(a.after)
    matched=x.keys()&y.keys();changed=collections.Counter();fields=collections.Counter()
    for k in matched:
        if x[k]!=y[k]:
            changed[k[0],x[k]['star'],k[3],k[4]]+=1
            fields.update(n for n in x[k].keys()|y[k].keys() if x[k].get(n)!=y[k].get(n))
    out={'beforeSha':sorted({r['sha'] for r in xmeta}),'afterSha':sorted({r['sha'] for r in ymeta}),'beforeCanonicalSha256':digest(x),'afterCanonicalSha256':digest(y),'beforeRows':len(x),'afterRows':len(y),'matchedRows':len(matched),'missingAfter':len(x.keys()-y.keys()),'newAfter':len(y.keys()-x.keys()),'changedRows':sum(changed.values()),'changedByCondition':[{'kind':k[0],'star':k[1],'arm':k[2],'targetPolicy':k[3],'count':v} for k,v in sorted(changed.items())],'changedFields':dict(fields)}
    pathlib.Path(a.out).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(out,ensure_ascii=False))
if __name__=='__main__':main()
