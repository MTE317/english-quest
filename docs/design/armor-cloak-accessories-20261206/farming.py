"""All-win, seeded route bootstrap. Same inventory pays direct materials and conversions."""
import csv
import math
import random
import statistics as st
import sys
from collections import Counter, defaultdict
from catalog import OUT,UP,read,table

SAMPLES=48

def quant(values,p):
    return sorted(values)[math.ceil(len(values)*p)-1]

def mean(values):
    return round(st.mean(values),3)

def run(snapshot,raw):
    s=read(snapshot); samples=read(raw); master=read(OUT/"master.json")
    rows=[]; waits=[]; availability=[]; batches=[]
    byid={g["id"]:g for g in master}
    peak={r["dungeon"]:int(r["minimumPeakStar"]) for r in csv.DictReader(open(UP/"public-access.csv"))}
    route_materials=defaultdict(list)
    for row in csv.DictReader(open(OUT/"material-routes.csv")):route_materials[row["material"]].append(row)
    means={}
    for index,(route,group) in enumerate(samples.items()):
        dungeon,season=route.split(":"); recs=group["records"]; items=group["items"]; node=next(n for n in s["nodes"] if n["id"]==dungeon)
        nb=node["battles"]; battles=[b for rec in recs for b in rec["battles"]]
        means[route]=Counter()
        for rec in recs:means[route].update(rec["materials"])
        means[route]={k:v/len(recs) for k,v in means[route].items()}
        roles=Counter()
        for rec in recs:roles.update(rec["kills"])
        counts=Counter(i for b in battles for i in b["ids"])
        r=dict(dungeon=dungeon,map=node["map"],star=node["star"],season=season,expeditions=len(recs),battlesPerRun=nb,
               killsPerRun={k:round(v/len(recs),2) for k,v in roles.items()},gearPerBattle=mean([b["normal"]+b["strong"] for b in battles]),
               qualityPerRun=[mean([x["rarity"][i] for x in recs]) for i in range(7)],
               sellAllG=mean([x["sale"] for x in recs]),dismantleAllPowder=mean([x["powder"] for x in recs]),
               dismantleAllFragments=[mean([x["fragments"][i] for x in recs]) for i in range(5)],battleAndBountyG=mean([x["gold"] for x in recs]),
               groupsPerBattle={key:round(sum(counts[i] for i,id in enumerate(items) if key in (byid[id]["slot"],byid[id]["category"]))/len(battles),3) for key in ["head","body","arm","cloak","accessory","heavy","medium","light"]})
        rows.append(r)
        for i,id in enumerate(items):
            p=sum(i in b["ids"] for b in battles)/len(battles)
            # Conditional on the measured enemy counts; do not infer infinity from zero rare hits.
            profile=node["profile"];g=byid[id];slot=g["slot"]
            chance=(profile["armor"]/900 if slot in ["head","body","arm"] else profile[slot]/(400 if slot=="accessory" else 100))
            for quality,norm,strong in [("any",1,1),("legendary+",.05,.12),("origin",.002,.005)]:
                prob=st.mean(1-(1-chance*norm)**b["normal"]*(1-chance*strong)**b["strong"] for b in battles)
                waits.append(dict(dungeon=dungeon,season=season,id=id,quality=quality,meanBattles=round(1/prob,3),p95=math.ceil(math.log(.05)/math.log1p(-prob)),observedAnyHit=round(p,4) if quality=="any" else ""))
        rng=random.Random(7301+index);order=["heavy","medium","light","heavy","medium","light"]
        for size in [1,6]:
            target=Counter()
            for j in range(size):
                for slot,cat in [("head",order[j]),("body",order[j]),("arm",order[j]),("cloak","cloak"),("accessory","ring"),("accessory","charm")]:
                    target[next(i for i,id in enumerate(items) if (byid[id]["slot"],byid[id]["category"])==(slot,cat))]+=1
            runs=[]
            for _ in range(128):
                left=target.copy(); t=0
                while any(v>0 for v in left.values()):
                    b=rng.choice(battles);t+=1;left.subtract(b["ids"])
                runs.append(t)
            batches.append(dict(dungeon=dungeon,season=season,people=size,meanBattles=mean(runs),p50=quant(runs,.5),p95=quant(runs,.95)))
    table("supply.csv",rows);table("target-waits.csv",waits);table("full-set-waits.csv",batches)
    recipes=read(OUT/"recipes.json")
    weapon=[dict(id=r["id"],star=r["star"],status=r["status"],materials={m["id"]:m["count"] for m in r["materials"]},gold=r["gold"]) for r in read(UP/"recipes.json")]
    conversion=defaultdict(set)
    for raw,ess in s["conversions"].items():conversion[ess].add(raw)
    # Farmer picks the cheapest-progress route using mean output per battle. Reserve raw ingredients first.
    def measure(label,needs,gold,star,seed,variant,extra=0):
        direct={m:n for m,n in needs.items() if m not in conversion}
        essence={m:n+extra for m,n in needs.items() if m in conversion}
        candidates={}
        for m in needs:
            usable=[route for route,y in means.items() if peak[route.split(":")[0]]<=star and
                    ((sum(y.get(raw,0) for raw in conversion[m])/5 if m in conversion else y.get(m,0))>0)]
            if not usable:return dict(recipe=label,variant=variant,status="blocked",unavailable=m)
            candidates[m]=max(usable,key=lambda route:(sum(means[route].get(raw,0) for raw in conversion[m])/5 if m in conversion else means[route].get(m,0))/len(samples[route]["records"][0]["battles"]))
        times=[];rng=random.Random(seed)
        for _ in range(SAMPLES):
            bag=Counter();g=0;t=0
            while True:
                deficit={m:max(0,n-bag[m]) for m,n in direct.items()}
                for m,n in essence.items():
                    deficit[m]=max(0,n-sum(max(0,bag[raw]-direct.get(raw,0))//5 for raw in conversion[m]))
                missing=[m for m,n in deficit.items() if n]
                if not missing and g>=gold:break
                if t>=30000:raise ValueError((label,needs,deficit))
                if missing:
                    m=max(missing,key=lambda k:deficit[k]/max(1,needs[k]));route=candidates[m]
                else:route=next(iter(candidates.values()))
                rec=rng.choice(samples[route]["records"]);bag.update(rec["materials"]);g+=rec["gold"];t+=len(rec["battles"])
            times.append(t)
        return dict(recipe=label,variant=variant,status="measured",meanBattles=mean(times),p50=quant(times,.5),p95=quant(times,.95),routes=sorted(set(candidates.values())))
    for i,r in enumerate(recipes):
        if r["status"]!="public":continue
        if r["original"] and r["materials"]!=r["original"]:
            availability.append(measure(r["id"],r["original"],r["gold"],r["star"],7197+i,"original"))
        for n in [1,6,10]:
            availability.append(measure(r["id"],{m:q*n for m,q in r["materials"].items()},r["gold"]*n,r["star"],7197+i,"x"+str(n)))
        if any(m in conversion for m in r["materials"]):
            availability.append(measure(r["id"],r["materials"],r["gold"],r["star"],7197+i,"x1_plus_one_matching_essence",1))
    # Cross-slot craft budget. Six adventurers each pay one recipe in each selected slot and one weapon.
    for star in range(1,8):
        armor=[r for r in recipes if r["status"]=="public" and r["star"]<=star]
        arms=[r for r in weapon if r["status"]=="public" and r["star"]<=star]
        chosen=[]
        for slot in ["head","body","arm","cloak","accessory","accessory"]:
            eligible=sorted((r for r in armor if byid[r["id"]]["slot"]==slot),key=lambda r:(-r["star"],r["id"]))
            chosen.extend(eligible[i%len(eligible)] for i in range(6))
        chosen.extend(sorted(arms,key=lambda r:(-r["star"],r["id"]))[:6])
        need=Counter()
        for r in chosen:need.update(r["materials"])
        rr=measure("6人共通在庫★"+str(star),need,sum(r["gold"] for r in chosen),star,7163+star,"joint_42_items")
        rr["items"]=[r["id"] for r in chosen];availability.append(rr)
    table("craft-farming.csv",availability)

if __name__=="__main__":run(*sys.argv[1:])
