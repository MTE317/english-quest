#!/usr/bin/env python3
"""Reproducible supply first-passage and joint recipe inventory models."""
import collections,csv,gzip,json,math,random,statistics,os
from pathlib import Path
D=Path(__file__).resolve().parent;O=D/'results'
def read(n):return json.loads((O/n).read_text())
def table(n,rs):
    with (O/n).open('w',newline='') as f:
        keys=list(dict.fromkeys(k for r in rs for k in r));w=csv.DictWriter(f,keys);w.writeheader();w.writerows({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()} for r in rs)
def stats(a):
    a=sorted(a);n=len(a);return {'n':n,'mean':statistics.mean(a),'p05':a[int((n-1)*.05)],'p50':a[int((n-1)*.5)],'p95':a[int((n-1)*.95)]} if a else {'n':0,'mean':None,'p05':None,'p50':None,'p95':None}
S=read('source.json');G=read('equipment.json');T=read('dungeon-tables.json');VARIANT=os.environ.get('EQ_RECIPE_VARIANT','');R=read('initial-recipes.json' if VARIANT=='initial' else 'recipes.json');U=read('unique-drops.json');RULE=read('rules.json');SUP=read('material-supply.json');RES=json.loads(gzip.decompress((O/'material-reservoir.json.gz').read_bytes()));GM={g['id']:g for g in G};NM={n['id']:n for n in S['worldRoutes']['nodes']};M={m['id']:m for m in S['materials']};mixed={'katana','axe','spear','hammer','staff','instrument'}
# Full-run survival prefixes preserve the correlation between bounty placement and other battles.
# Independent repeated runs are bootstrapped from the measured reservoir.
def waiting(records,pn,ps):
    b=records[0]['battles'];surv=[0]*(b+1)
    for rec in records:
        q=1.;surv[0]+=1
        for j,bc in enumerate(rec['battleCounts']):q*=((1-pn)**bc['normal'])*((1-ps)**bc['strong']);surv[j+1]+=q
    surv=[x/len(records) for x in surv];q=surv[-1]
    if q>=1:return {'mean':None,'p50':None,'p95':None}
    def quant(p):
        target=1-p;cycles=max(0,math.ceil(math.log(target)/math.log(q))-1) if q>0 else 0
        for j in range(1,b+1):
            if q**cycles*surv[j]<=target+1e-14:return cycles*b+j
        return (cycles+1)*b+1
    return {'mean':sum(surv[:-1])/(1-q),'p50':quant(.5),'p95':quant(.95)}
rows=[];party=[]
for t in T:
    recs=[r for k,rs in RES.items() if k.startswith(t['id']+':') for r in rs];ws=RULE['tables'][t['table']][0];ss=RULE['tables'][t['table']][2]
    targets=[(w['id'],'either',ws/16) for w in S['weaponTypes']]+[(k,str(h),ws/16*p) for k in sorted(mixed) for h,p in [(1,.7),(2,.3)]]+[(k,'1',ss/3) for k in ['small_shield','shield','great_shield']]
    for kind,h,p in targets:
        for quality,pn,ps in [('any',p,p),('legendary_plus',p*.05,p*.12)]:rows.append(dict(dungeon=t['id'],map=t['map'],star=t['star'],table=t['table'],kind=kind,hands=h,quality=quality,**waiting(recs,pn,ps),method='full_run_bootstrap_survival'))
    # Six distinct desired weapon categories, any hand; shields allocated to six hypothetical users.
    rng=random.Random(20261206+int(t['key']));ps=[];cover=[];shield_times=[];upgrades=[]
    wanted=['sword','dagger','spear','bow','staff','hammer'];cats=[w['id'] for w in S['weaponTypes']]
    for i in range(256):
        have=set();shields=0;covered=None;shielded=None;best={k:0 for k in wanted};upgrade=0;gearcount=0
        battle=0
        while battle<200 and (covered is None or shielded is None or battle<50):
            for bc in rng.choice(recs)['battleCounts']:
                battle+=1
                for strong,n in [(False,bc['normal']),(True,bc['strong'])]:
                    for _ in range(n):
                        z=rng.random();ri=rng.choices(range(7),[10,20,35,23,9,2.5,.5] if strong else [50,25,13,7,3.5,1.3,.2])[0]
                        if z<ws:
                            k=rng.choice(cats)
                            if k in wanted:
                                have.add(k)
                                if battle<=50 and ri>best[k]:best[k]=ri;upgrade+=1
                        elif z<ws+ss:shields+=1
                if len(have)==6 and covered is None:covered=battle
                if shields>=6 and shielded is None:shielded=battle
                if battle==10:cover.append(len(have))
                if battle==50:upgrades.append(upgrade)
                if battle>=200 or (covered and shielded and battle>=50):break
        ps.append(covered or 201);shield_times.append(shielded or 201)
    for metric,arr in [('six_distinct_weapon_categories',ps),('six_shields_any_kind',shield_times),('weapon_categories_after_10_battles',cover),('rarity_only_upgrades_first_50_battles',upgrades)]:party.append(dict(dungeon=t['id'],map=t['map'],metric=metric,**stats(arr),censoredAt=200,interpretation='supply_only_starters_retained; rarity_proxy_excludes_affixes_and_build'))
table('waiting-times.csv',rows);table('party-supply.csv',party)
# Bounty waiting includes its actual 8% per-run selection and weight among candidates.
uniqueRows=[]
for u in U:
    for c in u['candidates']:
        p=c['absoluteProbability'];kills=1/p
        for did in u['dungeons']:
            n=NM[did];bounties=n['bounties'];enc=.08/len(bounties) if u['role']=='bounty' else 1
            pe=enc*p
            uniqueRows.append({'monster':u['monsterId'],'equipment':c['equipmentId'],'dungeon':did,'role':u['role'],'totalDrop':u['totalProbability'],'itemDropPerKill':p,'encounterPerRun':enc,'killMean':kills,'killP50':math.ceil(math.log(.5)/math.log(1-p)),'killP95':math.ceil(math.log(.05)/math.log(1-p)),'expeditionMean':1/pe,'expeditionP50':math.ceil(math.log(.5)/math.log(1-pe)),'expeditionP95':math.ceil(math.log(.05)/math.log(1-pe)),'battleMean':n['battles']/pe})
table('unique-waiting.csv',uniqueRows)
# Joint-inventory craft model: rare materials, essences and displayed gold must coexist.
# Conversions cannot combine fractional quantities across distinct material IDs.
conv=S['essences']['conversions'];convN=S['essences']['conversionCount'];inverse=collections.defaultdict(list)
for mid,eid in conv.items():inverse[eid].append(mid)
recipeRows=[];policies=[]
for ri,r in enumerate(R):
    if r['status']!='public':
        recipeRows.append({'id':r['id'],'status':r['status'],'n':0,'mean':None,'p50':None,'p95':None,'reason':'未公開素材を仮想供給しない'});continue
    needs={x['id']:x['count'] for x in r['materials']}
    def available(stock,id):return sum(stock.get(m,0)//convN for m in inverse[id]) if id.startswith('essence_') else stock.get(id,0)
    eligible={k:rs for k,rs in RES.items() if next(t['star'] for t in T if k.startswith(t['id']+':'))<=r['star']}
    rates={};best={};valid=True
    for id in needs:
        rates[id]={}
        for key,rs in eligible.items():
            # Expected conversion-equivalent only for choosing a route; actual completion uses integer inventory.
            rate=statistics.mean(sum(x['materials'].get(m,0) for m in inverse[id])/convN if id.startswith('essence_') else x['materials'].get(id,0) for x in rs)/rs[0]['battles']
            if rate:rates[id][key]=rate
        if not rates[id]:valid=False;best[id]=None
        else:best[id]=max(rates[id],key=rates[id].get)
    policies.append({'id':r['id'],'routeByMaterial':best,'workshopLevel':r['workshopLevel'],'gold':r['gold'],'seasonWaitDays':'excluded; matching season selected, stock can persist','travelBattles':'excluded; route access assumed','facilityInvestment':'excluded; workshop already unlocked'})
    if not valid:
        recipeRows.append({'id':r['id'],'status':'sampling_gap','n':0,'mean':None,'p50':None,'p95':None,'reason':'256回/季節の抽選標本に供給がない。到達性検証と区別','missing':[id for id in needs if not rates[id]]});continue
    rng=random.Random(20261206+ri*1009);times=[];goldTimes=[];censored=0
    for trial in range(256):
        stock=collections.Counter();gold=0;battles=0;materialComplete=None
        while battles<10000:
            missing=[id for id,n in needs.items() if available(stock,id)<n]
            if not missing and materialComplete is None:materialComplete=battles
            if not missing and gold>=r['gold']:break
            if missing:
                target=max(missing,key=lambda id:(needs[id]-available(stock,id))/max(rates[id].values()));key=best[target]
            else:key=max(eligible,key=lambda k:statistics.mean(x['gold'] for x in eligible[k])/eligible[k][0]['battles'])
            sample=rng.choice(eligible[key]);stock.update(sample['materials']);gold+=max(0,sample['gold']);battles+=sample['battles']
        if battles>=10000:censored+=1
        times.append(materialComplete if materialComplete is not None else battles);goldTimes.append(battles)
    recipeRows.append({'id':r['id'],'status':'measured','star':r['star'],'workshopLevel':r['workshopLevel'],**stats(goldTimes),'materialOnlyMean':statistics.mean(times),'censored':censored,'seasonal':GM[r['id']]['seasons'],'method':'adaptive_full_expedition_bootstrap_integer_inventory','goldIncludes':'battle_and_bounty_minus_expedition_fee; no_sell_no_inn_no_investment'})
table(('initial-' if VARIANT=='initial' else '')+'recipe-time.csv',recipeRows);table(('initial-' if VARIANT=='initial' else '')+'recipe-farming-policy.csv',policies)
# Existing exact observations in CSV form for spreadsheet review.
for name in ['supply-frequency','supply-season','supply-monsters']:table(name+'.csv',read(name+'.json'))
print('waiting rows',len(rows),'party rows',len(party),'recipes',collections.Counter(x['status'] for x in recipeRows))
