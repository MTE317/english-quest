#!/usr/bin/env python3
"""Join post-694 route data with #688 current arms; disclose unmatched rows."""
import argparse,collections,json,statistics
p=argparse.ArgumentParser()
for name in ("historical","current","guard"):p.add_argument("--"+name,nargs="+",default=[])
a=p.parse_args()
def parse(paths):
    return [json.loads(l) for path in paths for l in open(path,encoding="utf-8") if l.strip()]
groups={k:parse(getattr(a,k)) for k in ("historical","current","guard")}
def key(row):
    return tuple(row.get(x) for x in ("site","tier","star","accuracy","policy","stage","profile","composition","partySeed","salt","seed"))
def idx(rows):
    rows=[row for row in rows if row.get("kind","pair")=="pair"]
    d={key(row):row["current"] for row in rows}
    if len(d)!=len(rows):raise ValueError("duplicate paired stratum/seed")
    return d
def summarize(xs,ys):
    def stats(rows):
        if not rows:return {}
        n=len(rows)
        d={"n":n}
        for label,condition in (("clear",lambda x:x.get("outcome") in ("clear","win")),
             ("wipe",lambda x:x.get("outcome") in ("wipe","loss")),("return",lambda x:x.get("outcome") in ("return","fled")),
             ("timeout",lambda x:x.get("outcome")=="timeout")):
            d[label]=sum(condition(x) for x in rows)
        for field in ("hpSpent","mpSpent","itemsUsed","questions","enemyActions","guards","endingKnockouts","unlocked","bountyOffers","bountyAttempts","optionalStrong"):
            values=[r[field] for r in rows if isinstance(r.get(field),(int,float))]
            d[field]=statistics.mean(values) if values else None
        return d
    return {"baseline":stats(xs),"candidate":stats(ys)}
indexes={k:idx(v) for k,v in groups.items()}
current=indexes["current"]
out={}
for label,left,right in [("historicalChange",indexes["historical"],current),("guardPolicy",current,indexes["guard"])]:
    common=sorted(left.keys()&right.keys(),key=str)
    mixed=collections.defaultdict(list)
    for k in common:
        x,y=left[k],right[k]
        if k[4]=="challenge" and not x.get("bountyOffers") and not y.get("bountyOffers"):continue
        mixed[(k[2] or k[1],k[3],k[4])].append((x,y))
    out[label]={"common":len(common),"leftOnly":len(left.keys()-right.keys()),"rightOnly":len(right.keys()-left.keys()),
        "strata":[{"starOrTier":k[0],"accuracy":k[1],"policy":k[2],**summarize(*zip(*v))} for k,v in sorted(mixed.items(),key=lambda x:str(x[0]))]}
out["coverage"]=[r for r in groups["current"] if r.get("kind")=="coverage" and not r.get("eligible")]
out["currentObservedSites"]=len({r["site"] for r in groups["current"] if r.get("kind")=="pair" and "site" in r})
print(json.dumps(out,ensure_ascii=False,indent=2))
