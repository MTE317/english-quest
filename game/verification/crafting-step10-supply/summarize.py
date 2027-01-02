#!/usr/bin/env python3
"""Spoiler-free aggregate, per-site statistics and per-material incidence.
Sampling unit: a site × independent series at a specified successful-clear
checkpoint. Star aggregate weights every site/series equally (not by battles,
encounter probability or duration). P90 is nearest rank; N=2 per site+arm is
a preliminary distribution, while pooled star samples are larger.
"""
import argparse, collections, csv, gzip, json, math, pathlib, statistics
C=('common','rare','legend','core','imprint','catalyst','jewel','other')
def kind(i):
    if i.startswith("craft_common_"):return "common"
    if i.startswith(("craft_rare_","ms_unique_")):return "rare"
    if i.startswith("craft_legend_"):return "legend"
    if i.startswith("ms_core_"):return "core"
    if i.startswith("ms_imprint_"):return "imprint"
    if i.startswith("ms_catalyst_"):return "catalyst"
    if i.startswith("adventure_jewel_"):return "jewel"
    return "other"
def totals(m):
    z={k:0 for k in C}
    for i,n in m.items():z[kind(i)]+=n
    return z
def stats(xs):
    a=sorted(xs); n=len(a)
    return dict(n=n,mean=round(statistics.mean(a),4),median=round(statistics.median(a),4),p90=a[max(0,math.ceil(n*.90)-1)],minimum=a[0],maximum=a[-1],zero=sum(x==0 for x in a))
def fields(r):
    got=totals(r["grossStock"]); net=totals(r["stock"]); spent=totals(r["costStock"])
    sold=sum(r["sale"]["sold"].values())
    return dict(gold=r["gold"],goldCost=r["goldCost"],netEarned=r["balance"]-r["initialGold"],balance=r["balance"],xp=r["xp"],ap=r["ap"],battles=r["battles"],meanPartyLv=statistics.mean(r["levels"]),searchUses=r["searchUses"],searchUnits=sum(r["costStock"].values()),targetReady=int(r["targetAffordable"]),saleRevenue=r["sale"]["revenue"],saleUnits=sold,saleRemaining=sum(r["sale"]["stock"].values()),grossMaterials=sum(got.values()),netMaterials=sum(net.values()),**{'gross_'+k:got[k] for k in C},**{'net_'+k:net[k] for k in C},**{'spent_'+k:spent[k] for k in C})
def group(rows, keys):
    clusters=collections.defaultdict(list)
    for r in rows: clusters[tuple(r[k] for k in keys)].append(r)
    return clusters
def summaries(rows,keys):
    out=[]
    for ids,rs in sorted(group(rows,keys).items()):
        values=[fields(r) for r in rs]; first=values[0]
        out.append({**dict(zip(keys,ids)),'sites':len({r['site'] for r in rs}),'samples':len(rs),'stats':{name:stats([v[name] for v in values]) for name in first}})
    return out
def open_input(path):
    return gzip.open(path,'rt',encoding='utf-8') if str(path).endswith('.gz') else open(path,encoding='utf-8')
def main():
    p=argparse.ArgumentParser();p.add_argument('inputs',nargs='+',type=pathlib.Path);p.add_argument('--out',type=pathlib.Path,required=True);p.add_argument('--allow-incomplete',action='store_true');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
    checks=[];meta=[];done=[];trips=[];seen=set();keys=set()
    for path in a.inputs:
        with open_input(path) as f:
            for i,line in enumerate(f,1):
                try:r=json.loads(line)
                except json.JSONDecodeError:
                    if a.allow_incomplete:continue
                    raise RuntimeError(f'{path}:{i} invalid')
                seen.add(r.get('kind'))
                if r['kind']=='meta':meta.append(r);continue
                if r['kind']=='done':done.append(r);continue
                if r['kind'] not in ('checkpoint','trip'):raise RuntimeError(r['kind'])
                r['targetPolicy']=r.get('targetPolicy','ordinary')
                key=(r['kind'],r['site'],r['trial'],r['arm'],r['targetPolicy'],r['trip'])
                if key in keys:raise RuntimeError(f'duplicate {key}')
                keys.add(key)
                (checks if r['kind']=='checkpoint' else trips).append(r)
    if not a.allow_incomplete:
        assert len(meta)==len(done)==len(a.inputs)
        assert sum(r['totalTrips'] for r in done)==len(trips)
        assert sum(r['totalBattles'] for r in done)==sum(r['battles'] for r in trips)
        for ids,rs in group(trips,('site','trial','arm','targetPolicy')).items():
            assert sorted(r['trip'] for r in rs)==list(range(1,max(r['trip'] for r in rs)+1)),ids
    star=summaries(checks,('star','targetPolicy','arm','trip'))
    site=summaries(checks,('site','star','targetPolicy','arm','trip'))
    with open(a.out/'summary.json','w',encoding='utf-8') as f:json.dump({'meta':meta,'done':done,'coverage':{'trips':len(trips),'battles':sum(r['battles'] for r in trips),'checkpoints':len(checks),'sites':len({r['site'] for r in trips})},'byStar':star},f,ensure_ascii=False,indent=2)
    # Exact per-material checkpoint distribution over (site,trial) within each
    # star. Absent material counts are explicitly counted as zero; include
    # only IDs observed at least once in this cluster.
    with gzip.open(a.out/'materials.jsonl.gz','wt',encoding='utf-8') as f:
        for ids,rs in sorted(group(checks,('site','star','targetPolicy','arm','trip')).items()):
            ids_seen=set().union(*[r['grossStock'].keys() for r in rs])
            for material in sorted(ids_seen):
                line=dict(zip(('site','star','targetPolicy','arm','trip'),ids),material=material,category=kind(material),gross=stats([r['grossStock'].get(material,0) for r in rs]),stock=stats([r['stock'].get(material,0) for r in rs]),spent=stats([r['costStock'].get(material,0) for r in rs]),sold=stats([r['sale']['sold'].get(material,0) for r in rs]))
                f.write(json.dumps(line,ensure_ascii=False,separators=(',',':'))+'\n')
    with open(a.out/'site.csv','w',newline='',encoding='utf-8') as f:
        keys=('site','star','targetPolicy','arm','trip','sites','samples')
        w=csv.writer(f);w.writerow([*keys,'metric','mean','median','p90','minimum','maximum','zero'])
        for r in site:
            for metric,s in r['stats'].items():w.writerow([*[r[k] for k in keys],metric,*[s[k] for k in ('mean','median','p90','minimum','maximum','zero')]])
    # Matched comparison of actual earned and net material supply; target
    # protection arm is separately labelled rather than pooled.
    paired=collections.defaultdict(dict)
    for r in checks:
        if r['targetPolicy']=='ordinary':
            paired[(r['site'],r['trial'],r['trip'],r['star'])][r['arm']]=r
    pairgroups=collections.defaultdict(list)
    for (site,trial,trip,star_no),arms in paired.items():
        if set(arms)=={'none','search'}:
            before,after=fields(arms['none']),fields(arms['search'])
            pairgroups[(star_no,trip)].append({k:after[k]-before[k] for k in ('gross_rare','net_rare','netMaterials','saleRevenue','searchUses','searchUnits','targetReady','netEarned')})
    pairrows=[]
    for (rank,trip),rows in sorted(pairgroups.items()):
        pairrows.append({'star':rank,'trip':trip,'samples':len(rows),'difference':{k:stats([r[k] for r in rows]) for k in rows[0]}})
    with open(a.out/'paired.json','w',encoding='utf-8') as f:json.dump(pairrows,f,ensure_ascii=False,indent=2)
    def fmt(s):return f"{s['mean']:.1f} / {s['median']:.1f} / {s['p90']:.1f}"
    report=['# STEP10 conditional material supply / economy audit','',f"Coverage: {len({r['site'] for r in trips})} sites, {len(trips):,} successful repeated expeditions, {sum(r['battles'] for r in trips):,} settled battles; {len(checks):,} checkpoints. Data are not win rates. All runs forced victories through native expedition and town settlement functions.",'','Fixed seeds and actual per-site trajectories. Every site × independent series equally weighted; each cell is mean / median / P90. P90 nearest-rank and site-specific results are preliminary when N is small. No fabricated materials; starter G only. Synthetic site / recipe progress granted; no equipment/stone crafting or combat consumptions in supply streams. Bounties challenged when encountered. First-clear rewards included once.','', '## 20-clear gross/net amounts; no search (ordinary target)','', '|★|N|Common|Rare incl shared|Legend|Net earned G|Separate sale revenue|','|--:|--:|--:|--:|--:|--:|--:|']
    for r in star:
        if r['trip']==20 and r['arm']=='none' and r['targetPolicy']=='ordinary':
            s=r['stats'];report.append(f"|{r['star']}|{r['samples']}|{fmt(s['gross_common'])}|{fmt(s['gross_rare'])}|{fmt(s['gross_legend'])}|{fmt(s['netEarned'])}|{fmt(s['saleRevenue'])}|")
    report+=['','## Paired 20-clear change with surplus-only search','', '|★|N pairs|Uses|Materials spent|Gross rare change|Net rare change|Net total change|','|--:|--:|--:|--:|--:|--:|--:|']
    for r in pairrows:
        if r['trip']==20:
            s=r['difference'];report.append(f"|{r['star']}|{r['samples']}|{fmt(s['searchUses'])}|{fmt(s['searchUnits'])}|{fmt(s['gross_rare'])}|{fmt(s['net_rare'])}|{fmt(s['netMaterials'])}|")
    report+=['','## Protected-target sensitivity (actual search transactions)','', '|★|N|Uses|Spent|Rare retained|Target ready indicator|','|--:|--:|--:|--:|--:|--:|']
    for r in star:
        if r['trip']==20 and r['targetPolicy']=='protected':
            s=r['stats'];report.append(f"|{r['star']}|{r['samples']}|{fmt(s['searchUses'])}|{fmt(s['searchUnits'])}|{fmt(s['net_rare'])}|{fmt(s['targetReady'])}|")
    report += ['','The separate resale branch executes actual material sales against a copy, retaining four of each sellable material and the chosen recipe requirements. Its cash is not added to the retained-stock supply arm; never count both the sold material and its proceeds in a crafting comparison. No direct gear drops. Legend and other unsellable materials are excluded by actual shop rules.','', 'All 1/3/5/10/20 checkpoint aggregates: summary.json; per-site: site.csv; per-material count distributions (including zeros across trials): materials.jsonl.gz; paired comparison: paired.json. Exact raw trip records and reproducible runner provided separately. No balance table modification.']
    (a.out/'REPORT.md').write_text('\n'.join(report)+'\n',encoding='utf-8')
if __name__=='__main__':main()
