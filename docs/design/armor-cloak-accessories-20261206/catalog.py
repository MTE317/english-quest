"""Compile the ID-preserving catalogue from snapshot.mjs. Python standard library only."""
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from names import NAMES, PALETTES

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = HERE / "results"
UP = HERE.parent / "individual-equipment-20261206" / "results"


def read(path):
    return json.loads(Path(path).read_text())


def jsonfile(name, value):
    # One record per line for diffs and simple streaming imports.
    with (OUT / name).open("w") as f:
        f.write("[\n")
        f.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in value))
        f.write("\n]\n")


def table(name, rows):
    rows = list(rows)
    with (OUT / name).open("w", newline="") as f:
        writer = csv.DictWriter(f, list(dict.fromkeys(k for row in rows for k in row)), lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: json.dumps(v, ensure_ascii=False, separators=(",", ":")) if isinstance(v,(dict,list)) else v for k,v in row.items()})


def index(rows):
    return {r["id"]: r for r in rows}


# Total replacement of the existing single-piece DEF=RES budget. Rates are per H.
WEIGHT = {
    "heavy": {"DEF": .94, "RES": .53, "HP": .76},
    "medium": {"DEF": .70, "RES": .66, "DEX": .13},
    "light": {"DEF": .38, "RES": .86, "MAG": .12, "MP": .21},
}
SLOT = {"head": .84, "body": 1.32, "arm": .84}
ACC = {"ring":{"STR":.18}, "necklace":{"HP":.86}, "bracelet":{"DEX":.18}, "charm":{"MP":.38}}
FALLBACK = {
    "heavy": ["DEF","HP","COUNTER","ALL_STATUS_RES"], "medium":["DEX","HP","CRT","RES"],
    "light":["MP","MAG","RES","HEAL_POWER"], "cloak":["RES","EVA","FIRST_SPD","HP"],
    "ring":["CRT","STR","CRIT_DMG","LUK"], "necklace":["HP","RES","ALL_STATUS_RES","HEAL_POWER"],
    "bracelet":["DEX","FIRST_HIT","SPD","CRT"], "charm":["MP","MAG","MP_SAVE","PARTY_BUFF_POWER"],
}
OPPOSITE = dict(zip("fire ice water thunder wind earth dark light blunt slash pierce".split(),
                    "ice fire thunder water earth wind light dark pierce blunt slash".split()))
LIMIT = {"EVA":3,"CRT":4,"CRIT_DMG":12,"MP_SAVE":6,"MP_ON_HIT":1,"CRIT_MP":1,"LIFESTEAL":2,
         "REGEN":1,"ATTACK_HEAL":4,"COUNTER":5,"EXTRA_HIT":4,"PHYS_CUT":4,"MAGIC_CUT":4,
         "FIRST_SPD":10,"FIRST_HIT":10,"HEAL_POWER":10,"PARTY_BUFF_POWER":7,"DOT_POWER":10,
         "ALL_STATUS_RES":7,"STATUS_RATE":8,"STATUS_RES":11,"TYPE_BONUS":13,"VS_STATUS":10,
         "EXP":4,"DROP":4,"DEF_PIERCE":6,"WEAK_DMG":8,"NORMAL_ALL":15,"ENDURE":1}
# Hand-authored additions. Each accepts a different tactical cost or target.
ADDITIONS = [
 ("u_bulk_bark", "樹門の樹皮籠手","arm","heavy",3,"map2_gate_bulk","blunt","DEF HP COUNTER TYPE_BONUS:golem","積層した樹皮に石の蝶番。拳の側だけが厚い。"),
 ("u_baruk_cinder", "灰竜の炉鱗鎧","body","heavy",6,"map4_den_baruk","fire","STR HP PHYS_CUT STATUS_RES:burn","煤けた鱗の隙間が熾火色に光る胸甲。"),
 ("u_orthez_shroud","封骸の経帷子","cloak","cloak",7,"map5_null_orthez","dark","MAG MP TYPE_BONUS:undead STATUS_RES:seal","擦り切れた墨染めの布に封印の白い縫い目。"),
 ("u_almiraj_pin","月兎の角留め","accessory","charm",1,"map1_bounty_almiraj","pierce","FIRST_SPD DEX EVA FIRST_HIT","小さな白角を銀線で束ねた留め具。"),
 ("u_morla_veil","深淵の薄衣","cloak","cloak",5,"map3_bounty_morla","water","MAG MP_SAVE STATUS_RES:curse TYPE_BONUS:aberration","触腕に似た藍色の房が、歩くたびに揺れる。"),
 ("cr_rook_mantle","月鴉の肩掛け","cloak","cloak",2,None,"dark","TYPE_BONUS:ghost FIRST_SPD RES MP","月夜の羽を灰色の革帯に重ねた短い肩掛け。"),
 ("cr_venom_cuff","毒紡ぎの手甲","arm","medium",2,None,None,"DEX STATUS_RATE:poison DOT_POWER:poison STATUS_RATE:toxic","指の節に薬液用の翠色の小瓶を仕込む。"),
 ("cr_field_satchel","薬師の匂い袋","accessory","charm",1,None,None,"FIRST_SPD HP MP STATUS_RES:silence","薬草を詰めた麻袋に、すぐ開ける長い引き紐。"),
 ("cr_sunlit_stole","暁祷のストール","cloak","cloak",4,None,"light","HEAL_POWER MAG MP PARTY_BUFF_POWER","金糸を織り込んだ白布。肩から細く垂らす。"),
]
CUSTOM_MATS = {"cr_rook_mantle":{"dark_crow_rare":1,"essence_dark_1":1},
               "cr_venom_cuff":{"poison_cap_rare":1,"essence_life_1":1},
               "cr_field_satchel":{"slime_mat":3,"nut_squirrel_mat":2},
               "cr_sunlit_stole":{"essence_light_1":2,"essence_water_1":1}}
SILHOUETTE = {"head":"額と側頭部を覆う","body":"胸と腰を守る","arm":"手首から肘を包む",
              "cloak":"肩を留めて背へ垂らす","accessory":"金具に小さな意匠を彫った"}
TEXTURE = {"heavy":"鋲留めの板金","medium":"重ね革と留め糸","light":"織布と細い刺繍","cloak":"織り目の見える布",
           "ring":"一連の指輪","necklace":"鎖付きの首飾り","bracelet":"留め金付きの腕輪","charm":"紐付きの護符"}
ROLE = {"heavy":"物理攻撃を受け止める","medium":"守りと器用さを両立する","light":"術者の魔力と魔法防御を補う",
        "cloak":"魔法に備えながら先手を取りやすくする","ring":"打撃の力を支える","necklace":"生命力を支える",
        "bracelet":"精密な手さばきを助ける","charm":"魔力の蓄えを増やす"}


def base(star, slot, cat, s, variant=None):
    h = s["tiers"][str(star)]["armorBase"] * 1.6 / 3
    if slot in SLOT:
        coeff = {k: v*SLOT[slot] for k,v in WEIGHT[cat].items()}
        if slot == "arm": coeff[{"heavy":"STR","medium":"DEX","light":"MAG"}[cat]] = coeff.get({"heavy":"STR","medium":"DEX","light":"MAG"}[cat],0)+.12
        if slot == "head": coeff["MP" if cat=="light" else "HP"] = coeff.get("MP" if cat=="light" else "HP",0)+.18
    else:
        coeff = {"RES":.43,"SPD":.045} if slot=="cloak" else ACC[cat].copy()
    if variant=="u_baruk_cinder": coeff["DEF"] *= .8; coeff["STR"] = .24
    if variant=="cr_sunlit_stole": coeff={"RES":.26,"MAG":.15,"MP":.2}
    return {k:round(h*v,3) for k,v in coeff.items()}


def main(snapshot):
    s=read(snapshot)
    eq=index(s["targets"]); oldrecipes=index(s["recipes"])
    old_ids=set(eq)
    starters={v for j in s["starters"].values() for v in j.values()}
    ids_by_mon=defaultdict(list)
    for u in read(UP/"unique-drops.json"):
        for c in u["candidates"]: ids_by_mon[c["equipmentId"]].append(u["monsterId"])
    source, dungeon_mon=defaultdict(list),defaultdict(set)
    peaks={r["dungeon"]:int(r["minimumPeakStar"]) for r in csv.DictReader(open(UP/"public-access.csv"))}
    for n in s["nodes"]:
        for h in n["habitat"]:
            mid=h["id"]; dungeon_mon[mid].add(n["id"])
            for m in s["sources"][mid]["materials"]:
                source[m["id"]].append(dict(dungeon=n["id"], monster=mid, season=h["season"], raw=m["id"], cost=1))
    for raw, essence in s["conversions"].items():
        for r in source.get(raw,[]): source[essence].append(dict(r,cost=5))
    loc=lambda mat,star:[r for r in source.get(mat,[]) if peaks[r["dungeon"]]<=star]
    mats=s["materials"]; unique=read(UP/"unique-drops.json")
    crafts=[]; out=[]; audit=[]; roles=[]; access=[]; oldraw={}
    for name in ["equipment","uniques","recipes"]:
        for record in csv.DictReader(open(ROOT/"data"/(name+".csv"),encoding="utf-8-sig")):
            if record["id"] in old_ids:oldraw[record["id"]]=record
    demand=Counter()
    for r in read(UP/"recipes.json"):
        if r["status"]=="public": demand.update({m["id"]:m["count"] for m in r["materials"]})
    weapons=demand.copy()
    additions={a[0]:a for a in ADDITIONS}
    for id,name,slot,cat,star,mid,el,pool,art in ADDITIONS:
        eq[id]=dict(id=id,name=name,slot=slot,kind=cat if slot=="accessory" else None,armorWeight=cat if slot in SLOT else None,
                    star=star,unique=bool(mid),source=mid or "専用制作",recipeId=None if mid else id)
        if mid: ids_by_mon[id]=[mid]
    for id,e in eq.items():
        star=e["star"]; slot=e["slot"]; cat=e.get("armorWeight") or e.get("kind") or ("cloak" if slot=="cloak" else "charm")
        cl="unique" if e["unique"] else "craft" if e.get("recipeId") else "generic"
        rec=oldrecipes.get(id,{}); new=additions.get(id); ids=ids_by_mon.get(id,[]) if cl=="unique" else []
        if cl=="unique" and not ids:ids=[m for m in dungeon_mon if id in s["sources"][m]["unique"]]
        digs=sorted({d for m in ids for d in dungeon_mon[m]})
        generic_re=re.search(r"_t(\d+)$",id)
        canonical=re.sub(r"_t\d+$","_t"+str(star*2),id) if generic_re else id
        status="public" if star<=7 else "deferred"
        if cl=="generic" and id!=canonical:status="starter_only" if id in starters else "legacy_only"
        if cl=="unique" and not digs:status="legacy_only" if star<=7 else "deferred"
        if cl=="generic" and status=="public":digs=[n["id"] for n in s["nodes"] if n["star"]==star]
        staged=s["stagedSlots"].get(id) or {}
        fixed=dict(staged.get("fixed",{})); pool={}; original=s["candidates"].get(id,{})
        baseline={k:(sum(v)/2 if isinstance(v,list) else v) for k,v in staged.get("pool",{}).items()} or original
        keys=list(baseline)
        if new:keys=new[7].split()
        if id=="craft_medium_head_s7":keys=["HIT","DEX","EVA","HP"]
        if id=="craft_heavy_body_s7":keys=["SHIELD_POWER","DEF","HP","COUNTER"]
        if id=="cr1_light_body":keys=["HEAL_POWER","HEAL_RECEIVED","MP","RES"]
        el=(new[6] if new else next((k.split(":")[1] for k in keys if k.startswith("ELEM_RES:") and k.split(":")[1] in OPPOSITE),None))
        if el and el in OPPOSITE:fixed.update({"ELEM_RES:"+el:15,"ELEM_RES:"+OPPOSITE[el]:-12})
        if cl!="generic":
            for key in keys+FALLBACK[cat]+["HP","MP","RES","DEX"]:
                key=key.replace("特効:","TYPE_BONUS:")
                if key=="STATUS_RES":key="ALL_STATUS_RES"
                if key.startswith("STATUS_ON_HIT:"):key="STATUS_RATE:"+key.split(":")[1]
                meta=s["effects"].get(key)
                if not meta or not meta["supported"] or meta["unit"]=="fixed_coefficient" or key in fixed or key in pool or key.startswith(("ELEMENT:","ELEM_RES:")):continue
                family=key.split(":")[0]
                default=(8+5*star if family=="HP" else 3+2*star if family=="MP" else 2+1.1*star) if meta["unit"]=="flat" else min(LIMIT.get(family,10),meta["max"])
                pool[key]=round(min(default,baseline.get(key,default)),1)
                if len(pool)==4: break
        before={}; after={}; unlock=None; seasons=[]; season_mats=[]
        if cl=="craft":
            before={part.rsplit(":",1)[0]:int(part.rsplit(":",1)[1]) for part in rec.get("materials","").split("|") if part}
            initial=before or CUSTOM_MATS[id]; after={}
            for mat,count in initial.items():
                if status=="public" and not loc(mat,star):
                    kind=mats.get(mat,{}).get("kind","rare")
                    rank=min(star,7)
                    eligible=[m for m in source if m in mats and m not in after and m not in initial and loc(m,star) and
                              mats[m]["kind"] in (["essence"] if kind=="essence" else ["common","rare","boss"]) and
                              any(r["season"]=="all" for r in loc(m,star)) and
                              (m.endswith("_"+str((rank+2)//3)) if kind=="essence" else mats[m]["rank"] in [max(1,rank-1),rank])]
                    assert eligible,(id,mat)
                    mat=min(eligible,key=lambda m:(demand[m],abs(rank-mats[m]["rank"]),m))
                    count=1 if mats[mat]["kind"]!="common" else 4
                after[mat]=after.get(mat,0)+count
            if id=="cr_map3_tide_chest":after={"map3_palace_neptos_core":2,"essence_water_2":1}
            if status=="public":
                demand.update(after)
                digs=sorted({r["dungeon"] for m in after for r in loc(m,star)})
                for m in after:
                    if all(r["season"]!="all" for r in loc(m,star)):
                        season_mats.append(m);seasons.extend(r["season"] for r in loc(m,star))
            unlock=int(rec.get("workshop_rank",star))
            crafts.append(dict(id=id,star=star,status=status,workshop=unlock,gold=int(rec.get("gold",s["economy"][str(star)]["craft_gold"])),materials=after,original=before,seasonalMaterials=season_mats))
        mon=ids if cl=="unique" else sorted({r["monster"] for m in after for r in loc(m,star)}) if cl=="craft" and status=="public" else []
        name=NAMES[slot,cat].split()[star-1] if cl=="generic" and id==canonical else e["name"]
        description=(rec.get("description") or (new[8] if new else name+"。"+ROLE[cat]+"。"))
        if not new and (status=="public" or cl=="generic" and id==canonical):
            description=(description if cl!="generic" else name+"。"+ROLE[cat]+"。")
        g=dict(id=id,name=name,slot=slot,category=cat,aptitude=("jobArmor."+cat if slot in SLOT else "all:1"),star=star,
               group=cl,status=status,base=base(star,slot,cat,s,id),fixed=fixed,uniquePool=pool,
               commonRule=("generic_quality" if cl=="generic" else "signature_2to4_common_0to2"),recipe=id if cl=="craft" else None,
               workshop=unlock,acquisition=("initial" if status=="starter_only" else "none" if status!="public" else {"unique":"kill","generic":"drop","craft":"workshop"}[cl]),
               dungeons=digs if status=="public" else [],monsterSources=mon if status=="public" else [],seasons=sorted(set(seasons)),materials=after,
               description=description,appearance=new[8] if new else name+"。"+SILHOUETTE[slot]+TEXTURE[cat]+"。"+(rec.get("description") or ""),
               palette=PALETTES[star-1],sourceIndex="routes.csv#equipment="+id if status=="public" else None,
               successor=canonical if cl=="generic" and canonical!=id else None)
        out.append(g)
        action="新規追加" if new else "維持" if status=="starter_only" else "統合" if g["successor"] else "未公開保留" if status in ["deferred","legacy_only"] else "変更"
        audit.append(dict(id=id,classify=action,old=oldraw.get(id),oldRuntime= {k:v for k,v in e.items() if k!="id"} if not new else None,
                          oldCandidates=original,stagedR7=s["stagedSlots"].get(id),oldMaterials=before,newBase=g["base"],newFixed=fixed,newPool=pool,newMaterials=after,
                          status=status,successor=g["successor"],newName=name,source=g["acquisition"]))
    for u in unique:
        prior={c["equipmentId"]:c["absoluteProbability"] for c in u["candidates"]}
        new=next((a[0] for a in ADDITIONS if a[5]==u["monsterId"]),None)
        conditional=({"midboss":.12,"bounty":.30}.get(u["role"],.15)) if new else 0
        extra=(1-sum(prior.values()))*conditional
        for d in u["dungeons"]:
            node=next(n for n in s["nodes"] if n["id"]==d)
            encounter=.08/len(node["bounties"]) if u["role"]=="bounty" else 1
            roles.append(dict(monster=u["monsterId"],name=u["name"],role=u["role"],dungeon=d,currentRuntime=u["currentIndependentRates"],reference=prior,afterExisting=prior,
                         added=new,initialOnMiss=(.12 if new else 0),onMiss=conditional,addedPerKill=round(extra,6),extraPerExpedition=round(extra*encounter,6),encounter=encounter,meanExpeditions=round(1/(extra*encounter),2) if extra else None,
                         p95Expeditions=__import__("math").ceil(__import__("math").log(.05)/__import__("math").log1p(-extra*encounter)) if extra else None))
    for n in s["nodes"]:
        for g in out:
            if n["id"] not in g["dungeons"]:continue
            mids=[h for h in n["habitat"] if g["group"]=="generic" or h["id"] in g["monsterSources"]]
            access.append(dict(dungeon=n["id"],equipment=g["id"],route=g["acquisition"],sources=mids))
    jsonfile("master.json",out);table("master.csv",out);table("inventory.csv",audit)
    table("recipes.csv",crafts);jsonfile("recipes.json",crafts);table("strong-enemies.csv",roles)
    table("routes.csv",access);table("effects.csv",[dict(id=g["id"],fixed=g["fixed"],pool=g["uniquePool"]) for g in out if g["fixed"] or g["uniquePool"]])
    table("seasonal.csv",[dict(id=g["id"],name=g["name"],star=g["star"],seasons=g["seasons"],materials=g["materials"],fixed=g["fixed"]) for g in out if g["seasons"]])
    table("material-routes.csv",[dict(material=m,**r) for m,rs in sorted(source.items()) for r in rs])
    table("demand.csv",[dict(material=m,name=mats[m]["name"],kind=mats[m]["kind"],weapons=weapons[m],armor=demand[m]-weapons[m],combined=demand[m],sixCopies=6*demand[m],sources=len(source.get(m,[]))) for m in sorted(set(demand)|set(source)) if m in mats])
    assert len(old_ids)==497 and len(s["jobArmor"])==50 and len(s["nodes"])==45
    assert all(len(g["uniquePool"])==4 and not (g["fixed"].keys()&g["uniquePool"].keys()) for g in out if g["group"]!="generic")
    assert all(g["dungeons"] for g in out if g["status"]=="public")
    for r in crafts:
        if r["status"]=="public":assert all(loc(m,r["star"]) for m in r["materials"])
    for star in range(1,13):
        pool=[g for g in out if g["star"]==star and g["group"]=="generic" and not g["successor"]]
        assert len(pool)==14 and len({(g["slot"],g["category"]) for g in pool})==14
    print(len(out),Counter(g["status"] for g in out),Counter(r["classify"] for r in audit))

if __name__=="__main__":
    main(sys.argv[1])
