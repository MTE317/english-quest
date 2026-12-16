#!/usr/bin/env python3
"""Aggregate matched dungeon outcomes. Explicitly preserve missing/timeout rows."""
import collections, json, statistics, sys
rows=[json.loads(line) for path in sys.argv[1:] for line in open(path,encoding="utf-8") if line.strip()]
coverage=[r for r in rows if r["kind"]=="coverage"]
pairs=[r for r in rows if r["kind"]=="pair"]
def stats(group):
    def arm(key):
        a=[r[key] for r in group]; n=len(a)
        avg=lambda k: statistics.mean(x[k] for x in a if isinstance(x.get(k),(float,int))) if any(isinstance(x.get(k),(float,int)) for x in a) else None
        return {"n":n,"clears":sum(r.get("traversed",False) for r in a),
          "wipes":sum(r.get("wiped",False) for r in a),"earlyReturns":sum(r.get("outcome")=="return" for r in a),
          "timeouts":sum(r.get("outcome")=="timeout" for r in a),
          **{k:avg(k) for k in ("questions","rounds","hpSpent","mpSpent","itemsUsed","endingKnockouts","targetBattles","optionalStrong")},
          "settled":sum(r.get("retained") is not None for r in a),
          "meanXp":statistics.mean(r["resources"]["xp"] for r in a),"meanAp":statistics.mean(r["resources"]["ap"] for r in a),
          "meanGrossGold":statistics.mean(r["resources"]["gold"] for r in a),
          "meanRolledGear":statistics.mean(r["resources"]["rolledGear"] for r in a)}
    return {"control":arm("control"),"current":arm("current"),
        "clearLost":sum(r["control"]["traversed"] and not r["current"]["traversed"] for r in group),
        "clearGained":sum(r["current"]["traversed"] and not r["control"]["traversed"] for r in group)}
gr=collections.defaultdict(list)
for r in pairs:
    gr[(r["site"],r["accuracy"],r["policy"])].append(r)
print(json.dumps({"plannedSites":len({r["site"] for r in coverage}),"observedSites":len({r["site"] for r in pairs}),
    "zeroEligibility":[r for r in coverage if r["eligible"]==0],
    "strata":[{"site":s,"accuracy":a,"policy":p,**stats(g)} for (s,a,p),g in sorted(gr.items())]},ensure_ascii=False))
