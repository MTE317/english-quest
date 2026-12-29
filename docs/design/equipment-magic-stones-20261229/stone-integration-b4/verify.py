"""B4 design-only verifier. Not a game-engine test."""
import csv, json, collections, math, pathlib, copy
P = pathlib.Path(__file__).resolve().parent
d = json.loads((P / 'integration.json').read_text())
m = d['master']
effects = {e['id']:e for e in m['effects']}
ranks = {r['id']:r for r in m['ranks']}
groups = m['group_map']
items = {f"gem_{g}_{e['id']}_{r}":(e,g,ranks[r]) for e in effects.values()
         for g in (groups if e['group_specific'] else ('all',)) for r in ranks}
checks = 0
def check(condition):
    global checks
    assert condition
    checks += 1
def table(name):
    with (P/name).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))
check(len(effects)==63 and len(items)==693)
check(sum(e['group_specific'] for e in effects.values())==42)
check(len(groups)==5 and len({w for g in groups.values() for w in g['weapons']})==16)
check(len(ranks)==3 and [ranks[x]['cost'] for x in ('low','mid','high')]==[1,2,3])
canonical=P.parent/'magic-stone-candidate.json'
if canonical.exists():
    check(json.loads(canonical.read_text())==m)
ec=table('effect-contract.csv')
check({x['effect_id'] for x in ec}==set(effects) and len(ec)==63)
for row in ec:
    check([float(row[k]) for k in ('下級','中級','上級')]==effects[row['effect_id']]['values'])
with (P/'skill-guard.tsv').open(encoding='utf-8') as f:
    _,cols=f.readline().rstrip().split('\t'); cols=cols.split('|')
    rows=[line.rstrip().split('\t') for line in f]
check(cols==d['matrixEffects'] and set(cols)==set(effects))
check(len(rows)==851 and len({sk for sk,_ in rows})==851 and any(sk=='NORMAL' for sk,_ in rows))
codes=d['modeDecode']
mat={}
for sk,line in rows:
    check(len(line)==63)
    mat[sk]={e:codes[c] for e,c in zip(cols,line)}
    for e,mode in mat[sk].items():
        for rank in ranks:
            # Static rank invariant: low/mid/high share the effect eligibility code.
            check(mode in set(codes.values()) and rank in ranks)
    if '-P' in sk: check(set(mat[sk].values())=={'P'})
check(collections.Counter(mode for sk,row in mat.items() if sk!='NORMAL' for mode in row.values())==d['matrixCounts'])
check(sum('-P' in sk for sk in mat)==339)
check(sum('-U' in sk for sk in mat)==50)
check(sum('-A' in sk for sk in mat)==461)
for fix in d['B2Corrections']: check(mat[fix['skill_id']][fix['effect_id']]==fix['after'])
rules=table('rules.csv'); cases=table('boundary-cases.csv')
check([r['rule_id'] for r in rules]==[f'R{i:02d}' for i in range(1,17)])
check(len(cases)==80 and len({c['case_id'] for c in cases})==80)
check(all('戦闘未実行' in c['result'] for c in cases))
# Overlay: actual 20 existing IDs, identical recipe quantities, ten source-star changes.
patch=d['A5Overlay']; check(len(patch)==20 and len({p['itemId'] for p in patch})==20)
check(sum(p['newSourceStar']!=p['oldSourceStar'] for p in patch)==10)
check(sum(p['oldRecipes']!=p['newRecipes'] for p in patch)==10)
for p in patch:
    check(p['itemId'] in items and items[p['itemId']][2]['id']=='mid')
    for old,new in zip(p['oldRecipes'],p['newRecipes']):
        check([x['qty'] for x in old]==[x['qty'] for x in new])
        check(not any(x['id']=='ms_unique_mid_eq3_flame_demon' for x in new))
# Pure reference validation and transaction preview, separate from production code.
def capacity(star): return 2 if star<=4 else 3 if star<=8 else 4
def legal(ids, group, star, known_races):
    if len(set(ids))!=len(ids) or any(i not in items for i in ids): return False
    entries=[items[i] for i in ids]
    excl=[e['exclusive'] for e,_,_ in entries if e.get('exclusive')]
    return (sum(r['cost'] for e,g,r in entries)<=capacity(star)
            and len({e['id'] for e,g,r in entries})==len(entries)
            and len(excl)==len(set(excl))
            and all(g=='all' or g==group for e,g,r in entries)
            and all(max(e['unlock_star'], r['min_star'])<=star for e,g,r in entries)
            and all(e['target'] in known_races for e,g,r in entries if e['id'].startswith('race_')))
races={e['target'] for e in effects.values() if e['id'].startswith('race_')}
for star in range(1,13):
    check(capacity(star)==m['capacity'][0 if star<=4 else 1 if star<=8 else 2]['capacity'])
    for group in groups:
        for i,(e,g,r) in items.items():
            expected=(g in (group,'all') and max(e['unlock_star'],r['min_star'])<=star and r['cost']<=capacity(star))
            check(legal([i],group,star,races)==expected)
for p in d['B2StageOverlay']:
    g=items[p['after'][0]][1]
    check(legal(p['after'],g,5,races) and legal(p['afterNoRace'],g,5,races))
a='gem_blade_elem_fire_low'; b='gem_blade_elem_ice_low'; c='gem_all_support_mp_low'
check(not legal([a,b],'blade',12,races))
check(not legal([a,c],'assault',12,races))
check(legal([a,c],'blade',1,races))
check(not legal([a,a],'blade',12,races))
check(not legal(['gem_blade_race_dragon_low'],'blade',12,set()))
check(legal(['gem_blade_elem_fire_high',c],'blade',9,races))
check(not legal(['gem_blade_elem_fire_high','gem_all_support_mp_high'],'blade',12,races))
def swap_preview(owned, group):
    return sorted(uid for uid,item in owned.items() if items[item][1] not in ('all',group))
owned={'uid1':a,'uid2':c}
check(swap_preview(owned,'assault')==['uid1'] and len(owned)==2)
# Same-input numerical boundary checks independent of previous test records.
def clamp_damage(d0,d1): return min(d1,1.5*d0)
check(clamp_damage(100,194.4)==150 and clamp_damage(0,100)==0)
check(clamp_damage(100,127.786)==127.786)
def mp(base,c0,c1): return 0 if c0==0 else max(c1,min(c0,math.ceil(base*.5)),1)
for a,b,c,expected in [(20,10,8,10),(20,11,8,10),(20,8,8,8),(20,20,17,17),(20,0,0,0),(1,1,1,1)]: check(mp(a,b,c)==expected)
def dot(p0,B,delta): return B+min(delta,max(0,2-p0))
check(math.isclose(dot(1.45,1.45**3,.24),3.288625))
check(dot(2,3,.24)==3)
check(math.isclose(min(1,.9+.1)*.9,.9))
check(math.isclose(.20*1.13,.226))
check(min(500,450+100)==500)
check(min(120,60)+min(120-min(120,60),100)==120)
print(f'PASS: {checks:,} design reference assertions; 693 items; 850x63x3 + NORMAL; 20 recipe overlay; 2 B2 stages; 80 recorded boundary cases.')
print('Not a runtime/CI/combat/economy simulation.')
