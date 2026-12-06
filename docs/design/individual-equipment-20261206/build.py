#!/usr/bin/env python3
"""Design-only compiler. All generated artifacts stay beside this script."""
import csv, json, collections, random, re, copy
from pathlib import Path
D=Path(__file__).resolve().parent; ROOT=D.parents[2]; OUT=D/'results'
def read(p): return json.loads(Path(p).read_text())
def put(name,obj): (OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
def table(name,rows):
    if not rows:return
    with (OUT/name).open('w',newline='') as f:
        keys=list(dict.fromkeys(k for r in rows for k in r));w=csv.DictWriter(f,keys);w.writeheader()
        w.writerows({k:json.dumps(v,ensure_ascii=False,separators=(',',':')) if isinstance(v,(dict,list)) else v for k,v in r.items()} for r in rows)
S=read(OUT/'source.json'); B=read(D.parent/'equipment-balance-20261206/proposal.json')
EQ={x['id']:x for x in S['equipment']}; M={x['id']:x for x in S['materials']}; MON={x['id']:x for x in S['monsters']}; REC={x['id']:x for x in S['recipes']}; W={x['id']:x for x in S['weaponTypes']}; BW={x['id']:x for x in B['weapons']}
N=[x for x in S['worldRoutes']['nodes'] if not x.get('pending')]; NM={n['id']:n for n in N}; DG={x['id']:x for x in S['dungeons']}
DUAL={'sword','katana','dagger','axe','hammer','gun'}; MIX={'katana','axe','spear','hammer','staff','instrument'}; SHIELDS=['small_shield','shield','great_shield']; START={v for x in S['starters'].values() for v in x.values() if v}
locations=collections.defaultdict(list)
for n in N:
    for h in n['habitat']: locations[h['id']].append({'dungeon':n['id'],'map':n.get('region',1),'star':DG[n['id']]['rank'],'season':h['season']})
# The source of truth is the active reward profile, not source_monster metadata.
supply=collections.defaultdict(list)
for mid,locs in locations.items():
    for mat in S['loot'][mid]['materials']:
        for loc in locs:supply[mat['id']].append(dict(loc,monster=mid,conversionFrom=None,conversionCount=1))
for mid,eid in S['essences']['conversions'].items():
    for loc in supply.get(mid,[]):supply[eid].append(dict(loc,conversionFrom=mid,conversionCount=S['essences']['conversionCount']))
unique_sources=collections.defaultdict(list)
for mid,loc in locations.items():
    for uid in S['loot'][mid]['unique']:unique_sources[uid].append(mid)
# Exact common-pool registry; runtime effects not in the common pool remain legal only as unique effects.
registry={x['id']:dict(x) for pool in S['candidates'].values() for x in pool}
for id in ['HP','MP','STR','MAG','DEF','RES','SPD','LUK','DEX','DOT_POWER','STATUS_RES','VS_DEBUFFED','NORMAL_ALL','ENDURE','REGEN','BOUNTY_CHANCE','STATUS_ON_HIT:poison','STATUS_ON_HIT:toxic','STATUS_ON_HIT:burn','STATUS_ON_HIT:bleed','STATUS_ON_HIT:stun','STATUS_ON_HIT:bind','STATUS_ON_HIT:freeze','STATUS_ON_HIT:paralysis','STATUS_ON_HIT:blind','STATUS_ON_HIT:silence','STATUS_ON_HIT:seal','STATUS_ON_HIT:doom']:
    registry.setdefault(id,{'id':id})
# Per-item raw base ceilings, not new combat caps. 80–120%, facility and two-hand multipliers apply later.
CAP={'CRT':8,'CRIT_DMG':16,'EVA':5,'EXTRA_HIT':8,'DEF_PIERCE':12,'RES_PIERCE':12,'TYPE_BONUS':20,'WEAK_DMG':12,'VS_STATUS':18,'VS_DEBUFFED':14,'DOT_POWER':14,'ELEM_DMG':14,'ELEM_RES':20,'LIFESTEAL':4,'MP_SAVE':9,'MP_ON_HIT':2,'HEAL_POWER':12,'PARTY_BUFF_POWER':9,'COUNTER':7,'EVA_COUNTER':7,'PHYS_CUT':5,'MAGIC_CUT':5,'STATUS_ON_HIT':12,'STATUS_RATE':12,'STATUS_RES':15,'FIRST_HIT':18,'FIRST_SPD':15,'OVERHEAL_SHIELD':15,'EXP':8,'DROP':6,'REGEN':3,'NORMAL_ALL':20,'BOUNTY_CHANCE':1,'ENDURE':1}
FALLBACK={'sword':['STR','CRT','WEAK_DMG','MP_SAVE'],'greatsword':['STR','DEF_PIERCE','CRIT_DMG','HP'],'katana':['DEX','CRT','CRIT_DMG','FIRST_HIT'],'dagger':['DEX','EVA','SPD','CRIT_DMG'],'axe':['STR','DEF_PIERCE','HP','CRIT_DMG'],'spear':['DEX','FIRST_HIT','WEAK_DMG','STR'],'bow':['DEX','WEAK_DMG','CRT','FIRST_HIT'],'hammer':['STR','DEF_PIERCE','HP','COUNTER'],'fist':['STR','SPD','EXTRA_HIT','LIFESTEAL'],'staff':['MAG','HEAL_POWER','MP_SAVE','RES'],'tome':['MAG','MP_SAVE','WEAK_DMG','MP_ON_HIT'],'instrument':['MAG','PARTY_BUFF_POWER','HEAL_POWER','MP'],'gun':['DEX','FIRST_HIT','DEF_PIERCE','CRT'],'whip':['DEX','STATUS_ON_HIT:bind','VS_STATUS:bind','SPD'],'scythe':['STR','STATUS_ON_HIT:bleed','VS_STATUS:bleed','LIFESTEAL'],'fan':['MAG','PARTY_BUFF_POWER','SPD','MP_SAVE'],'small_shield':['EVA','RES','SPD','MAGIC_CUT'],'shield':['DEF','RES','COUNTER','HP'],'great_shield':['DEF','HP','PHYS_CUT','STATUS_RES']}
def value(k,s):
    f=k.split(':')[0]
    if f in ['STR','DEX','MAG','DEF','RES','SPD','LUK']:return round(2+1.35*(s-1),1)
    if f=='HP':return 10+6*(s-1)
    if f=='MP':return 5+3*(s-1)
    return min(CAP.get(f,12),round({'CRT':2,'EVA':2,'EXTRA_HIT':3,'COUNTER':3,'EVA_COUNTER':3,'PHYS_CUT':2,'MAGIC_CUT':2,'LIFESTEAL':2,'MP_ON_HIT':1,'MP_SAVE':3,'HEAL_POWER':5,'PARTY_BUFF_POWER':4,'STATUS_ON_HIT':8,'TYPE_BONUS':12,'BOUNTY_CHANCE':1,'ENDURE':1,'NORMAL_ALL':20}.get(f,5)+.8*(s-1),1))
def effects(g,provided=None):
    original=provided if provided is not None else S['uniqueCandidates'].get(g['id'],{})
    out={}; changes=[]
    for k,v in original.items():
        nk=k.replace('特効:','TYPE_BONUS:')
        if nk=='STR' and g['kind'] in ['dagger','bow','gun','whip']:nk='DEX'
        if nk=='DOT_POWER' and any(x.startswith('STATUS_ON_HIT:bind') for x in original):nk='STATUS_RATE:bind'
        if nk=='VS_STATUS:poison' and 'STATUS_ON_HIT:toxic' in original:nk='VS_STATUS:toxic'
        if nk in g.get('intrinsic',{}):continue
        if nk not in registry:raise ValueError((g['id'],nk))
        v=min(v,CAP.get(nk.split(':')[0],float('inf')))
        if nk.startswith('TYPE_BONUS:'):v=min(v,12+g['star'])
        out[nk]=v
    for k in FALLBACK[g['kind']]:
        if len(out)>=4:break
        if k not in g.get('intrinsic',{}):out.setdefault(k,value(k,g['star']))
    # Prefer first four authored traits, retaining the original order for review.
    return dict(list(out.items())[:4])
# Shape per category/hand count; tier and individual signature are stored on every row.
SHAPE={'sword':'細身の直刃と十字鍔','greatsword':'幅広の両刃と長い握り','katana':'反りのある片刃と円鍔','dagger':'短い両刃と小型の柄','axe':'片刃の斧頭と木柄','spear':'葉形の穂先と直線の柄','bow':'湾曲した弓身と張った弦','hammer':'角形の鎚頭と頑丈な柄','fist':'左右一対の拳甲','staff':'結晶を留めた杖頭','tome':'金具付きの厚い魔導書','instrument':'響孔と弦を備えた竪琴','gun':'単銃身の短銃と湾曲した握り','whip':'節を連ねたしなる鞭','scythe':'三日月の大刃と長柄','fan':'放射状の骨を持つ開いた扇','small_shield':'前腕に留める小型円盾','shield':'中央稜のある逆三角盾','great_shield':'足元まで覆う縦長の塔盾'}
MAT=['銅','鉄','銀鋼','黒鉄','黒晶鋼','竜鋼','封印鋼','星銀','蒼晶鋼','深紅鋼','白金','極光鋼']; COLOR=['赤銅・茶','鋼灰・青','銀・青緑','黒・銀','黒・紫','深紅・金','濃紺・銀','銀・紫','蒼・白','紅・黒','白金・青','白・虹彩']
def visual(g):
    shape=SHAPE[g['kind']]
    if g['kind']=='instrument':shape='柄に小さな鈴を束ねた片手用楽器' if g['hands']==1 else ('横笛と両手の指穴' if '笛' in g['name'] else shape)
    if g['kind']=='staff':shape+='と'+('短い握り' if g['hands']==1 else '身長ほどの長い軸')
    keys=list(g['uniquePool'])+list(g['fixedEffects']); emblem=next((k.split(':')[1] for k in keys if ':' in k),g['concepts'][0])
    mats=g.get('materials',[]);main=next((M[x['id']]['name'] for x in mats if not x['id'].startswith('essence')),MAT[g['star']-1])
    return {'style':'既存JRPGドット絵。輪郭1px、輪郭を保つ3段階陰影、文字なし','shape':shape,'size':'小型' if g['kind'] in ['dagger','small_shield','fan'] else '大型' if g['hands']==2 or g['kind']=='great_shield' else '中型','hands':g['hands'],'mainMaterial':main,'colors':COLOR[g['star']-1],'decoration':g['name']+'の意匠を柄・表面の一点に集約','glow':g['addedElement'] or next((k.split(':')[1] for k in g['fixedEffects'] if k.startswith('ELEM_RES:') and g['fixedEffects'][k]>0),'なし'),'silhouette':shape+'／'+g['name'],'origin':'素材 '+main+' を用いた '+g['concepts'][0]+' 向けの意匠','motif':emblem}
def concepts(fx):
    pairs=[('STR','筋力'),('DEX','技術'),('CRT','会心'),('EXTRA_HIT','連撃'),('PIERCE','貫通'),('ELEM','属性'),('TYPE_BONUS','種族特効'),('STATUS','状態異常'),('DOT_POWER','継続ダメージ'),('LIFESTEAL','吸収'),('MP','継戦'),('HEAL','回復'),('PARTY_BUFF','支援'),('CUT','防御'),('DEF','防御'),('RES','防御'),('COUNTER','反撃'),('EVA','機動'),('SPD','機動'),('EXP','探索'),('DROP','探索'),('MAG','魔法')]
    return list(dict.fromkeys(v for k,v in pairs if any(k in f for f in fx))) or ['汎用']
G=[]; audit=[]; recipes=[]
legacy_levels={x['id']:int(x['item_lv']) for file in ['equipment.csv','uniques.csv'] for x in csv.DictReader((ROOT/'data'/file).open(encoding='utf-8-sig'))}
# Exact authored amendments for existing items; other changes are systematic and exposed in the audit.
OV={
 'cr2_fan_autumn':{'pool':{'PARTY_BUFF_POWER':8,'MAG':3,'RES':6,'MP_SAVE':5}},
 'cr1_katana':{'pool':{'DEX':2,'CRT':3,'CRIT_DMG':6,'FIRST_HIT':15}},
 'cr1_bow':{'pool':{'DEX':3,'WEAK_DMG':6,'CRT':2,'FIRST_HIT':15}},
 'cr1_gun':{'pool':{'DEX':3,'FIRST_HIT':15,'WEAK_DMG':5,'DEF_PIERCE':5}},
 'craft_hammer_s4':{'hands':2},'cr_map5_breach_hammer':{'hands':2},'craft_hammer_s6':{'hands':2},'craft_tome_s12':{'name':'創世の典録'},'cr3_axe':{'hands':2},'cr3_spear_boss':{'hands':2},'cr3_instrument':{'hands':2},
 'u_map5_azravel_drop':{'name':'零号の封印剣'},
 'u_storm_eagle':{'name':'テンペスト','pool':{'STR':7,'WEAK_DMG':10,'SPD':5,'TYPE_BONUS:bird':16}},
 'u_map2_sylvan_branch':{'name':'森王の若枝弓','pool':{'DEX':6,'WEAK_DMG':8,'TYPE_BONUS:plant':12,'CRT':5}},
 'u_map3_coral_drop':{'name':'潮断ち','hands':1},'u_map3_neptos_drop':{'name':'海王の渦槍','hands':2},
 'u_map4_aster_drop':{'name':'星詠みの長杖','hands':2},'u_map4_caeloth_drop':{'name':'天蓋の翼槍','hands':2},
 'cr_shield_stone':{'map':2,'pool':{'DEF':4,'HP':18,'PHYS_CUT':3,'STATUS_RES:stun':7}},
 'cr_shield_coral':{'map':3,'pool':{'RES':6,'MAGIC_CUT':3,'MP':10,'EVA':3}},
 'cr_shield_tide':{'map':3,'pool':{'HP':28,'DEF':8,'MAGIC_CUT':4,'COUNTER':4}},
 'cr_shield_star':{'map':4,'pool':{'HEAL_POWER':9,'RES':9,'MAG':7,'OVERHEAL_SHIELD':10}},
 'cr_shield_dragon':{'map':4,'pool':{'HP':45,'DEF':10,'COUNTER':6,'PHYS_CUT':4}},
 'cr_shield_machine':{'map':5,'pool':{'DEF':12,'RES':10,'MP_SAVE':6,'STATUS_RES:paralysis':12}},
 'cr_shield_seal':{'map':5,'pool':{'RES':13,'MAGIC_CUT':5,'MP':20,'STATUS_RES:seal':15}},
}
# All candidate additions explicitly specify IDs, materials/source, hands, values and identity.
ADDS=[]
def craft(id,name,k,h,s,ma,mat,ess,pool,fixed=None):ADDS.append(dict(id=id,name=name,kind=k,hands=h,star=s,map=ma,material=mat,essence=ess,pool=pool,intrinsic=fixed or {},cls='craft'))
def drop(id,name,k,h,s,ma,mid,pool,fixed=None):ADDS.append(dict(id=id,name=name,kind=k,hands=h,star=s,map=ma,monster=mid,pool=pool,intrinsic=fixed or {},cls='unique'))
craft('cr_oborozuki','朧月','katana',2,1,1,'cave_bat_rare','wing_bug',{'DEX':3,'CRT':3,'FIRST_HIT':12,'EVA':2})
craft('cr_brute','ブルート','axe',2,1,1,'wolf_pup_rare','beast_dragon',{'STR':4,'HP':14,'DEF_PIERCE':5,'TYPE_BONUS:beast':12})
craft('cr_rainstaff','慈雨の長杖','staff',2,1,1,'slime_rare','life',{'HEAL_POWER':6,'MP':8,'MAG':2,'OVERHEAL_SHIELD':6})
craft('cr_fairybell','フェアリーベル','instrument',1,1,1,'prank_pixie_rare','spirit',{'PARTY_BUFF_POWER':5,'RES':3,'MP_SAVE':3,'EVA':2})
craft('cr_granpierce','グランピアース','spear',2,2,2,'stone_statue_rare','machine',{'STR':5,'DEF_PIERCE':7,'TYPE_BONUS:golem':14,'FIRST_HIT':12})
craft('cr_bonecrusher','砕骨の大鎚','hammer',2,2,2,'skeleton_rare','soul',{'STR':5,'STATUS_ON_HIT:stun':9,'VS_STATUS:stun':12,'HP':20})
craft('cr_aquafang','アクアファング','dagger',1,4,3,'map3_drowned_neval_rare','water',{'DEX':7,'LIFESTEAL':3,'ELEM_DMG:water':10,'EVA':3})
craft('cr_celestia','セレスティア','fan',1,4,3,'map3_altar_selene_core','spirit',{'MAG':7,'PARTY_BUFF_POWER':8,'HEAL_POWER':9,'RES':7})
craft('cr_glaciel','グラシエル','spear',2,4,3,'map3_palace_glacien_rare','ice',{'DEX':7,'STATUS_ON_HIT:freeze':8,'VS_STATUS:freeze':12,'WEAK_DMG':9})
craft('cr_nocturne','ノクターン','instrument',1,4,3,'map3_city_neris_core','soul',{'MP':16,'MP_SAVE':7,'PARTY_BUFF_POWER':8,'RES':8})
craft('cr_valheit','ヴァルハイト','greatsword',2,5,4,'map4_obsid_sord_rare','earth',{'STR':10,'DEF_PIERCE':10,'CRIT_DMG':12,'HP':34})
craft('cr_astral','アストラル','bow',2,5,4,'map4_spring_aster_core','light',{'DEX':10,'WEAK_DMG':11,'CRT':5,'ELEM_DMG:light':10})
craft('cr_solignis','ソル・イグニス','fist',2,6,4,'map4_den_ryuzan_core','beast_dragon',{'STR':10,'EXTRA_HIT':7,'LIFESTEAL':3,'TYPE_BONUS:dragon':16})
craft('cr_arcray','アークレイ','gun',1,6,5,'map5_tower_volkrax_rare','thunder',{'DEX':12,'FIRST_HIT':16,'ELEM_DMG:thunder':12,'MP_ON_HIT':2})
craft('cr_mercurius','メルクリウス','katana',2,6,5,'map5_core_lumegis_core','machine',{'DEX':11,'CRT':6,'EVA':4,'STATUS_RES:paralysis':12})
craft('cr_abysscode','アビスコード','tome',2,7,5,'map5_null_azravel_core','humanoid_demon',{'MAG':13,'MP_SAVE':9,'TYPE_BONUS:aberration':18,'STATUS_RES:seal':14})
craft('cr_mirage','ミラージュ','small_shield',1,1,1,'cave_bat_rare','wing_bug',{'EVA':3,'SPD':2,'RES':2,'EVA_COUNTER':3})
craft('cr_ironfang_guard','鉄牙の盾','shield',1,1,1,'goblin_rare','humanoid_demon',{'STR':2,'COUNTER':4,'DEF':3,'HP':10})
craft('cr_beastwall','野獣の城壁','great_shield',1,1,1,'wolf_pup_rare','beast_dragon',{'HP':18,'DEF':3,'PHYS_CUT':3,'STATUS_RES:stun':5})
craft('cr_ventoguard','ヴェントガード','small_shield',1,2,2,'wisp_dragonfly_rare','wind',{'DEX':4,'EVA':3,'RES':3,'SPD':3},{'ELEM_RES:wind':20,'ELEM_RES:earth':-15})
craft('cr_granrock','グランロック','great_shield',1,2,2,'stone_statue_rare','machine',{'DEF':5,'HP':22,'PHYS_CUT':3,'STATUS_RES:stun':8})
craft('cr_lumiere','ルミエール','small_shield',1,4,3,'map3_moon_aurea_rare','light',{'MAG':6,'HEAL_POWER':8,'RES':7,'MP_SAVE':5},{'ELEM_RES:light':20,'ELEM_RES:dark':-15})
craft('cr_pearlshell','パールシェル','shield',1,4,3,'map3_drowned_neval_rare','water',{'RES':9,'MAGIC_CUT':4,'MP':16,'STATUS_RES:freeze':10})
craft('cr_bronzebastion','ブロンズバスティオン','great_shield',1,4,3,'map3_palace_brass_rare','machine',{'DEF':9,'COUNTER':5,'PHYS_CUT':4,'STR':6})
craft('cr_shadowcrystal','黒晶の影盾','small_shield',1,5,4,'map4_obsid_sord_rare','earth',{'CRT':5,'EVA':4,'RES':8,'CRIT_DMG':9})
craft('cr_voltguard','雷装盾ヴォルト','shield',1,5,4,'map4_ridge_zaig_core','thunder',{'MAGIC_CUT':4,'RES':10,'COUNTER':5,'STATUS_RES:paralysis':12},{'ELEM_RES:thunder':25,'ELEM_RES:earth':-20})
craft('cr_obsidianwall','オブシディアン','great_shield',1,5,4,'map4_obsid_sord_rare','earth',{'DEF':10,'HP':40,'PHYS_CUT':4,'STATUS_RES:stun':12},{'ELEM_RES:earth':25,'ELEM_RES:water':-15})
craft('cr_logica','演算盾ロジカ','small_shield',1,6,5,'map5_core_lumegis_core','machine',{'MAG':10,'MP':24,'MP_SAVE':7,'RES':10})
craft('cr_fulgur','フルグル','shield',1,6,5,'map5_tower_volkrax_rare','thunder',{'DEX':10,'COUNTER':6,'DEF':10,'STATUS_RES:paralysis':12})
craft('cr_furnacewall','炉心の城塞','great_shield',1,5,5,'map5_foundry_bastion_core','machine',{'HP':42,'DEF':10,'REGEN':2,'PHYS_CUT':4},{'ELEM_RES:fire':25,'ELEM_RES:ice':-20})
# Midboss drops. Existing main boss rewards (including other slots) remain in the same categorical lottery.
for a in [
 ('u_well_maul','井守の戦鎚','hammer',2,1,1,'map1_well_keeper',{'STR':3,'DEF_PIERCE':6,'TYPE_BONUS:amorphous':12,'HP':12}),
 ('u_oathblade','黒騎士の誓剣','greatsword',2,5,1,'map1_castle_mordred',{'STR':9,'CRIT_DMG':12,'RES':8,'LIFESTEAL':3}),
 ('u_cathedral','カテドラル','great_shield',1,2,2,'map2_catacombs_verm',{'DEF':5,'RES':4,'STATUS_RES:curse':8,'HP':20}),
 ('u_drowned_blade','沈都の黒刃','katana',2,4,3,'map3_city_zalk',{'DEX':7,'CRIT_DMG':10,'STATUS_ON_HIT:bleed':10,'VS_STATUS:bleed':12}),
 ('u_leviaguard','レヴィアガード','great_shield',1,4,3,'map3_palace_triton',{'DEF':8,'RES':8,'COUNTER':5,'HP':30}),
 ('u_orion','オリオンの星弦','bow',2,6,4,'map4_canopy_orion',{'DEX':11,'CRT':6,'WEAK_DMG':11,'FIRST_HIT':16}),
 ('u_blackkey','黒鍵','dagger',1,5,5,'map5_seal_gramus',{'DEX':9,'STATUS_ON_HIT:seal':10,'VS_STATUS:seal':14,'EVA':4}),
 ('u_velgrade','ヴェルグラード','axe',2,6,5,'map5_core_vertig',{'STR':12,'DEF_PIERCE':12,'TYPE_BONUS:machine':16,'HP':38})]:drop(*a)
for a in [
 ('almiraj','ラピッドガード','small_shield',1,1,1,{'SPD':3,'EVA':3,'RES':2,'FIRST_SPD':8}),
 ('oberon','フェアリーエイジス','shield',1,1,1,{'RES':3,'MAGIC_CUT':3,'HEAL_POWER':4,'MP':7}),
 ('grimgar','巨獣の城壁','great_shield',1,3,1,{'HP':28,'DEF':7,'COUNTER':4,'PHYS_CUT':3}),
 ('morvan','冥灯の盾','shield',1,2,2,{'RES':5,'MP_SAVE':4,'MAGIC_CUT':3,'STATUS_RES:curse':8}),
 ('gald','グランファング','axe',2,2,2,{'STR':5,'DEF_PIERCE':7,'CRIT_DMG':8,'HP':18}),
 ('aerok','シルフィード','small_shield',1,3,2,{'EVA':4,'SPD':5,'RES':5,'EVA_COUNTER':4}),
 ('naglas','深碧の魔導書','tome',2,4,2,{'MAG':8,'MP_ON_HIT':2,'ELEM_DMG:water':10,'RES':6}),
 ('barl','マリンガード','shield',1,3,3,{'DEF':6,'RES':6,'STATUS_RES:poison':10,'COUNTER':4}),
 ('caelum','スカイフェザー','bow',2,3,3,{'DEX':6,'SPD':5,'WEAK_DMG':8,'CRT':4}),
 ('delgis','幻潮の小盾','small_shield',1,4,3,{'EVA':4,'RES':8,'MAGIC_CUT':3,'EVA_COUNTER':5}),
 ('morla','ディープバイト','whip',1,5,3,{'DEX':9,'STATUS_ON_HIT:toxic':10,'DOT_POWER:toxic':12,'LIFESTEAL':3}),
 ('ashkarn','灰燼の大盾','great_shield',1,4,4,{'HP':32,'RES':8,'MAGIC_CUT':4,'COUNTER':4}),
 ('obsidurn','ノクティス','greatsword',2,5,4,{'STR':10,'ELEM_DMG:dark':11,'LIFESTEAL':3,'CRIT_DMG':11}),
 ('stellar','ステラ','small_shield',1,5,4,{'HEAL_POWER':9,'MP':18,'RES':9,'EVA':4}),
 ('kaized','ドラグニス','shield',1,6,4,{'STR':9,'COUNTER':6,'DEF':11,'HP':36}),
 ('gearwulf','メタルファング','shield',1,5,5,{'DEX':8,'COUNTER':5,'DEF':9,'TYPE_BONUS:machine':15}),
 ('voldrant','ゼロバレル','gun',1,6,5,{'DEX':12,'FIRST_HIT':17,'DEF_PIERCE':11,'CRT':6}),
 ('asmod','アンチマジカ','shield',1,6,5,{'RES':12,'MAGIC_CUT':5,'MP_SAVE':7,'STATUS_RES:seal':12}),
 ('nullox','エターナルバスティオン','great_shield',1,7,5,{'HP':50,'RES':13,'MAGIC_CUT':5,'STATUS_RES:doom':12})]:
    mid,name,k,h,s,ma,pool=a;drop('u_bounty_'+mid+'_new',name,k,h,s,ma,f'map{ma}_bounty_{mid}',pool)
MATERIAL_REPAIRS={
 'mirror_sword':'map3_drowned_neval_rare',
 'craft_greatsword_s6':'map5_core_lumegis_core',
 'craft_katana_s6':'map4_canopy_caeloth_core',
 'craft_dagger_s6':'map3_drowned_neval_rare',
 'craft_spear_s6':'map4_canopy_caeloth_core',
 'craft_bow_s6':'map4_spring_aster_core',
 'craft_fist_s6':'map4_ridge_zaig_core',
 'craft_staff_s6':'map4_spring_aster_core',
 'craft_tome_s6':'map5_core_lumegis_core',
 'craft_instrument_s6':'map4_canopy_caeloth_core',
 'craft_gun_s6':'map5_tower_arkon_core',
 'craft_whip_s6':'map3_palace_pyra_rare',
 'craft_scythe_s6':'map4_den_ryuzan_core',
 'craft_fan_s6':'map3_altar_selene_core',
}
for a in ADDS:
 if a['id'] in ['cr_aquafang','cr_glaciel','cr_astral','cr_arcray']:
  a['addedElement']=a['essence']
# A public recipe never borrows unavailable legacy-map materials. Replacements are deterministic and audited.
def amounts(v):return [{'id':x.rsplit(':',1)[0],'count':int(x.rsplit(':',1)[1])} for x in v.split('|') if x]
def maxloc(mat):return min((x['star'] for x in supply.get(mat,[])),default=99)
def repair_mats(g,mats):
    changed=[];out=[]
    for x in mats:
        id=x['id'];loc=supply.get(id,[])
        if g['star']<=7 and (not loc or maxloc(id)>g['star']):
            essence=id.startswith('essence_')
            choices=[m for m in M.values() if (m['kind']=='essence')==essence and (essence or m['kind']=='rare') and supply.get(m['id']) and maxloc(m['id'])<=g['star']]
            if essence:
                stage=int(id.rsplit('_',1)[1]);fam=id.rsplit('_',1)[0]
                choices.sort(key=lambda m:(m['id'].rsplit('_',1)[0]!=fam,abs(m.get('essenceStage',1)-stage),abs(m['rank']-g['star']),m['id']))
            else:choices.sort(key=lambda m:(bool(m.get('season')),abs(maxloc(m['id'])-g['star']),m['id']))
            assert choices,(g['id'],id)
            id=MATERIAL_REPAIRS.get(g['id'],choices[0]['id']) if not essence else choices[0]['id'];changed.append({'from':x['id'],'to':id,'reason':'公開地域の同★以下に実ドロップ元がないため置換'})
        out.append({'id':id,'count':3 if id!=x['id'] and M[id]['kind']=='boss' else x['count']})
    merged=collections.Counter()
    for x in out:merged[x['id']]+=x['count']
    return [{'id':i,'count':c} for i,c in merged.items()],changed

def compile(g,addition=None):
    old=EQ.get(g['id']);ov=OV.get(g['id'],{});cl=addition['cls'] if addition else 'unique' if g.get('unique') else 'craft' if g.get('recipeId') else 'generic'
    kind=g['kind'];s=g['star'];name=ov.get('name',g['name']);hands=ov.get('hands',addition.get('hands') if addition else (1 if kind in SHIELDS else BW[kind]['defaultHands']))
    if kind=='instrument' and ('笛' in name or '竪琴' in name or 'リュート' in name):hands=2
    if kind in MIX and any(x in name for x in ['大太刀','野太刀','大斧','戦斧','大槍','長槍','大鎚','長杖']):hands=2
    intrinsic=(addition or {}).get('intrinsic',g.get('intrinsicEffects',{}))
    out={'id':g['id'],'name':name,'slot':'shield' if kind in SHIELDS else 'weapon','kind':kind,'hands':hands,'dualEligible':hands==1 and kind in DUAL,'dualRequirement':'対応する習得済み二刀流パッシブをセット' if hands==1 and kind in DUAL else None,'star':s,'itemLevelPolicy':'★基準。旧item_lvは互換情報のみ','class':cl,'initialDistribution':g['id'] in START,'basisRef':{'tier':'data/equipment_tiers.csv#'+str(s),'category':'data/shields.json#types.'+kind if kind in SHIELDS else '../equipment-balance-20261206/proposal.json#weapons.'+kind,'quality':'data/balance.json#crafting.base_multiplier' if cl=='craft' else 'unique=1.00' if cl=='unique' else 'data/rarities.csv','hands':'../equipment-balance-20261206/proposal.json#twoHand'},'baseElements':W[kind]['elements'] if kind in W else [],'addedElement':g.get('addedElement'),'fixedEffects':intrinsic,'uniquePool':{},'commonPoolRef':'armor' if kind in SHIELDS else 'weapon','commonRule':'exclude all fixed IDs and drawn unique IDs; common 0–2 for unique/craft','mapTargets':[],'publicDungeons':[],'seasons':[],'recipeId':g['id'] if cl=='craft' else None,'materials':[],'dropSources':[],'status':'public','classification':'変更','reasons':[]}
    if cl!='generic':
        inp=dict(g,intrinsic=intrinsic);out['uniquePool']=effects(inp,(addition or {}).get('pool',ov.get('pool')))
    if cl=='generic':
        odd=bool(re.fullmatch(r'.+_t\d+',g['id'])) and kind not in SHIELDS and int(g['id'].rsplit('_t',1)[1])%2==1
        out['newDrop']=not odd
        if odd:
            out['status']='starter_only' if out['initialDistribution'] else 'legacy_only';out['classification']='維持' if out['initialDistribution'] else '統合'
            out['mergedInto']=f'{kind}_t{2*s}';out['reasons'].append('同★同カテゴリー同性能の旧制作専用品。IDは保持し、新規入手は偶数tierへ集約')
        else:
            out['publicDungeons']=[n['id'] for n in N if DG[n['id']]['rank']==s];out['mapTargets']=sorted({NM[x].get('region',1) for x in out['publicDungeons']});out['seasons']=['all']
            if not out['publicDungeons']:out['status']='unreleased';out['classification']='保留'
    if cl=='craft':
        if addition:
            stage=1+(s-1)//3;mat=addition['material'];mats=[{'id':mat,'count':3 if M[mat]['kind']=='boss' else 1},{'id':f"essence_{addition['essence']}_{stage}",'count':1 if s<=3 else 2}]
        else:mats=amounts(REC[g['id']]['materials'])
        mats,repairs=repair_mats(out,mats)
        initialMats=copy.deepcopy(mats)
        # Initial supply run: star-4 stage-II essences dominate 100–185 battle recipes.
        # Keep conversion and drop rates; lower the local ingredient budget only.
        if s==4:
            for x in mats:
                if x['id'].startswith('essence_') and x['count']>1:
                    repairs.append({'id':x['id'],'fromCount':x['count'],'toCount':1,'reason':'供給試算の★4ボトルネックを緩和。エッセンス変換・敵ドロップ率は変更しない'})
                    x['count']=1
        out['materialChanges']=repairs;out['materials']=mats
        if repairs:out['reasons'].append('入手不能・攻略段階不一致の素材を公開地域の供給へ修正')
        out['workshopLevel']=min(s,11);out['goldRef']='data/economy_by_rank.csv#rank='+str(s)+'.craft_gold (displayed G)';out['gold']=next(x['craft_gold'] for x in S['economy'] if x['dungeon_rank']==s)
        viable=all(supply.get(x['id']) for x in mats)
        out['publicDungeons']=sorted({a['dungeon'] for x in mats for a in supply.get(x['id'],[]) if a['star']<=s})
        out['mapTargets']=sorted({NM[x].get('region',1) for x in out['publicDungeons']})
        out['seasons']=sorted({M[x['id']].get('season') for x in mats if M[x['id']].get('season')}) or ['all']
        out['status']='public' if viable and s<=7 else 'unreleased';out['classification']='変更' if out['status']=='public' else '保留'
        out['materialSources']={x['id']:[a for a in supply.get(x['id'],[]) if a['star']<=s] for x in mats}
        recipes.append({'id':g['id'],'equipmentId':g['id'],'workshopLevel':min(s,11),'star':s,'gold':out['gold'],'goldRef':out['goldRef'],'materials':mats,'initialMaterials':initialMats,'consumeEquipment':[],'status':out['status'],'sourceChoices':out['materialSources'],'seasonalStorageAllowed':True,'facilityInvestmentExcludedFromMaterialEstimate':True})
    if cl=='unique':
        mids=[addition['monster']] if addition else unique_sources[g['id']]
        out['dropSources']=mids
        out['publicDungeons']=sorted({l['dungeon'] for m in mids for l in locations[m]});out['mapTargets']=sorted({NM[x].get('region',1) for x in out['publicDungeons']});out['seasons']=['all']
        if not mids:
            out['status']='external_arena' if g.get('source','').startswith('arena_') else 'legacy_or_unreleased';out['classification']='維持' if out['status']=='external_arena' else '保留';out['legacySource']=g.get('source')
        else:out['reasons'].append('実際の公開報酬プロファイルを参照し、旧source名だけに依存しない')
    if addition:out['classification']='追加';out['targetMap']=addition.get('map');out['reasons'].append('持ち方・ビルド・盾の供給不足を補う')
    if out['uniquePool']!=S['uniqueCandidates'].get(g['id'],{}) and cl!='generic':out['reasons'].append('固有4候補を明示。DEX依存・効果発動条件・単品予算を調整')
    out['excludedCommonIds']=list(out['fixedEffects'])+(['ELEMENT:'+out['addedElement']] if out['addedElement'] else [])
    out['legacyItemLevel']=legacy_levels.get(g['id'],legacy_levels.get(REC.get(g['id'],{}).get('base_equipment_id')))
    out['itemLevel']=out['legacyItemLevel'] or 10*s-2
    out['concepts']=concepts(dict(out['uniquePool'],**out['fixedEffects']))
    out['description']=('抽選効果で使い分ける標準装備。' if cl=='generic' else '・'.join(out['concepts'][:3])+'を組み合わせる装備。')+('両手で扱う。' if hands==2 else '片手で扱う。')
    if out['fixedEffects']:out['description']+='固定の属性相性を持つ。'
    out['visual']=visual(out)
    out['dependencies']=['hands_and_twohand_evaluation','enchant_fixed_exclusion']
    if 'DEX' in out['uniquePool']:out['dependencies'].append('dex_runtime_and_common_pool')
    if ov.get('map'):out['targetMap']=ov['map']
    if old and out['classification']=='維持' and (out['hands']!=(W[kind]['hands'] if kind in W else 1) or out['uniquePool']!=S['uniqueCandidates'].get(g['id'],{}) or out['name']!=old['name']):
        out['classification']='変更';out['reasons'].append('初期配布・闘技場経路は維持し、持ち方または効果候補を変更')
    if old:
        audit.append({'id':g['id'],'beforeName':old['name'],'afterName':out['name'],'class':cl,'slot':out['slot'],'star':s,'classification':out['classification'],'status':out['status'],'oldHands':W[kind]['hands'] if kind in W else 1,'newHands':hands,'beforePool':S['uniqueCandidates'].get(g['id'],{}),'afterPool':out['uniquePool'],'beforeMaterials':REC.get(g['id'],{}).get('materials'),'afterMaterials':out['materials'],'materialChanges':out.get('materialChanges',[]),'mergedInto':out.get('mergedInto'),'reasons':out['reasons']})
    G.append(out)
for g in S['equipment']:
    if g['slot'] in ['weapon','shield']:compile(g)
for k in sorted(MIX):
    suffix={'katana':'野太刀','axe':'大斧','spear':'長槍','hammer':'大鎚','staff':'長杖','instrument':'リュート'}[k]
    for s in range(1,13):
        a={'cls':'generic','hands':2};compile({'id':f'{k}_2h_s{s}','name':MAT[s-1]+'の'+suffix,'kind':k,'star':s},a)
for a in ADDS:compile(a,a)
# Fixed seed, balanced allocation per map, frozen by output CSV/JSON.
rng=random.Random(20261206);assign=[]
for ma in range(1,6):
    ts=['weapon']*3+['armor']*3+['other']*3;rng.shuffle(ts)
    for n,t in zip(sorted([x for x in N if x.get('region',1)==ma],key=lambda x:x['key']),ts):assign.append({'id':n['id'],'key':n['key'],'name':n['name'],'map':ma,'star':DG[n['id']]['rank'],'battles':n['battles'],'table':S['runtimeDungeonProfiles'][n['id']]})
# Every public boss/midboss/bounty, including explicit zero-candidate entries.
drops=[]
for mid,loc in sorted(locations.items()):
    profile=S['rewardProfiles'].get(mid,{});role=profile.get('role',MON[mid].get('role'))
    if role not in ['boss','midboss','bounty']:continue
    ids=list(dict.fromkeys(S['loot'][mid]['unique']+[g['id'] for g in G if mid in g['dropSources']]))
    current={}
    for uid in S['loot'][mid]['unique']:
        current[uid]=profile.get('unique',{}).get('chance') if profile.get('unique',{}).get('id')==uid else EQ[uid].get('dropRate',0)
    total=(.35 if role=='bounty' else .12 if role=='midboss' else .15) if ids else 0
    # Preserve any existing total > 15% explicitly, bounded to a probability; never add a candidate as an independent roll.
    if role=='boss' and current:total=max(total,min(1,sum(current.values())))
    drops.append({'monsterId':mid,'name':MON[mid]['name'],'role':role,'dungeons':sorted({x['dungeon'] for x in loc}),'slots':1,'totalProbability':total,'candidates':[{'equipmentId':id,'weight':1,'absoluteProbability':total/len(ids)} for id in ids],'currentIndependentRates':current,'repeatable':True,'reason':'候補追加は条件付き抽選内で分配し総確率を維持。賞金首は新設35%、中ボス12%を提案'})
# Protect the other equipment slots; only generic crafting is disabled globally.
other=[{'id':g['id'],'slot':g['slot'],'action':'keep','class':'unique' if g.get('unique') else 'craft' if g.get('recipeId') else 'generic','genericCraftEnabled':False,'dropEnabled':not(g.get('unique') or g.get('recipeId')) and 'ドロップ' in g.get('source','')} for g in S['equipment'] if g['slot'] not in ['weapon','shield']]
all_recipe_audit=[]
for r in S['recipes']:
    if r['id'] in {g['id'] for g in G}:continue
    missing=[x['id'] for x in amounts(r['materials']) if not supply.get(x['id'])]
    all_recipe_audit.append({'id':r['id'],'materials':r['materials'],'missingPublicSources':missing,'action':'維持（防具等の個別再設計は対象外）','publicSourceStatus':'blocked' if missing else 'available','workshop':r['workshop_rank']})
counts=collections.Counter((g['class'],g['slot'],g['status'],g['kind'],g['hands'],g['star']) for g in G)
put('equipment.json',G);put('recipes.json',recipes);put('unique-drops.json',drops);put('dungeon-tables.json',assign);put('effect-registry.json',registry)
table('inventory.csv',audit);table('equipment.csv',[{k:v for k,v in g.items() if k not in ['materialSources','visual','basisRef']} for g in G]);table('appearance.csv',[dict(id=g['id'],name=g['name'],description=g['description'],**g['visual']) for g in G]);table('recipes.csv',recipes);table('dungeon-tables.csv',assign);table('unique-drops.csv',drops);table('other-slots.csv',other);table('other-recipes-audit.csv',all_recipe_audit)
table('counts.csv',[dict(zip(['class','slot','status','kind','hands','star'],k),count=v) for k,v in sorted(counts.items())])
table('effect-values.csv',[{'equipmentId':g['id'],'effectId':k,'origin':o,'baseValue':v,'minRoll':v if o=='fixed' or k.split(':')[0] in ['ELEMENT','ENDURE'] else round(v*.8,3),'maxRoll':v if o=='fixed' or k.split(':')[0] in ['ELEMENT','ENDURE'] else round(v*1.2,3),'twoHandScale':'never' if o=='fixed' else 'reference WORK3','facilityScale':'never' if o=='fixed' else 'reference enchant_grades.csv; at craft/reroll only'} for g in G for o,fx in [('fixed',g['fixedEffects']),('unique',g['uniquePool'])] for k,v in fx.items()])
demand=collections.defaultdict(list)
for r in recipes:
    for x in r['materials']:demand[x['id']].append({'recipe':r['id'],'count':x['count'],'status':r['status']})
table('material-demand.csv',[{'id':id,'name':M[id]['name'],'recipeCount':len(rs),'publicRecipeCount':sum(r['status']=='public' for r in rs),'unitsOneOfEach':sum(r['count'] for r in rs if r['status']=='public'),'recipes':rs,'sources':supply[id]} for id,rs in sorted(demand.items())])
put('material-supply.json',dict(supply))
put('rules.json',{'status':'design_only_not_runtime','seed':20261206,'sourceCommit':'90e45b6dc8ccb10f8780cc1740f74a9123dc6dde','tables':{'weapon':[.40,.33,.12,.05,.10],'armor':[.33,.40,.12,.05,.10],'other':[.30,.30,.18,.07,.15]},'tableOrder':['weapon','armor','shield','cloak','accessory'],'weaponCategories':'uniform_16','mixedHands':{'1':.7,'2':.3},'shieldCategories':'uniform_3','dropRef':'../loot-economy-20261206/proposal.json#drop','genericCraftingEnabled':False,'categoryCommonTraits':'disabled except base power, spell scaling, speed and base elements; WORK3 retained traits measured separately','uniquePoolCount':4,'uniqueDraw':[2,4],'commonDraw':[0,2],'numericJitter':[.8,1.2],'fixedNeverReroll':True,'rawCeilings':CAP,'fixedExcludedFromAllPools':True,'mergeIdsOnLoad':False,'saleDismantle':'defer WORK5','essenceConversions':'read current material-ID map; defer WORK6 changes','noShopNoSetNoDerivation':True})
put('build-summary.json',{'baselineCounts':dict(collections.Counter(g['class']+':'+g['slot'] for g in G if g['id'] in EQ)),'proposalCounts':dict(collections.Counter(g['class']+':'+g['slot'] for g in G)),'classification':dict(collections.Counter(g['classification'] for g in G)),'publicDedicated':sum(g['class']!='generic' and g['status']=='public' for g in G),'publicShieldDistribution':dict(collections.Counter(str(g.get('targetMap') or min(g['mapTargets']))+':'+g['kind'] for g in G if g['slot']=='shield' and g['class']!='generic' and g['status']=='public')),'recipeMaterialRepairs':sum(bool(g.get('materialChanges')) for g in G),'bossRows':len(drops),'additions':len(G)-len(audit)})
print(json.dumps(read(OUT/'build-summary.json'),ensure_ascii=False))

put('other-recipes-preserved.json',[r for r in S['recipes'] if r['id'] not in {g['id'] for g in G}])
table('generic-crafting-retirement.csv',[{'id':g['id'],'slot':g['slot'],'star':g['star'],'oldSource':g['source'],'newCraftEnabled':False,'idRetained':True} for g in S['equipment'] if not g.get('unique') and not g.get('recipeId')])

put('initial-recipes.json',[dict(r,materials=r['initialMaterials']) for r in recipes])
