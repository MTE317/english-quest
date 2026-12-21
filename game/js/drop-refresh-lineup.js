import { WEAPON_LINEUP } from './common-weapon-drops.js';
import { LINEUP_V2 } from './drop-lineup-v2-data.js?v=lineup-after-named-1';
// 不足している通常装備と、別★にも出現する賞金首の地点別固有品。
import { craftAccess } from './craft-access.js?v=ultimate-rarity-2';
import { armorAcquisitionDefinition, individualDefinition } from './individual-equipment.js?v=ultimate-rarity-2';

const NORMAL_ADDITIONS = [
  // id, 標準装備ID, 名称, 固定効果, 説明, 通常攻撃の追加属性
  ['dr1_guard_sword','sword_t2','衛兵の剣',{DEF:2},'威力を抑え、防御を補う剣。'],
  ['dr1_reach_greatsword','greatsword_t2','裂帛の大剣',{STR:2},'低めの基礎威力を腕力で補う大剣。'],
  ['dr1_scout_dagger','dagger_t2','斥候の短剣',{DEX:2},'器用さを補う短剣。'],
  ['dr1_aim_bow','bow_t2','照準の弓',{HIT:6},'狙いを定めやすい弓。'],
  ['dr1_guard_fist','fist_t2','組手の拳具',{DEF:2},'打ち合いで身を守る拳具。'],
  ['dr1_water_tome','tome_t2','水紋の魔導書',{},'通常攻撃に水属性を加える魔導書。','water'],
  ['dr1_aim_gun','gun_t2','長照準の銃',{HIT:6},'威力よりも命中を優先した銃。'],
  ['dr1_beast_whip','whip_t2','獣払いの鞭',{'TYPE_BONUS:beast':8},'獣に強い鞭。'],
  ['dr1_magic_scythe','scythe_t2','霊刃の鎌',{MAG:2},'魔力を補う鎌。'],
  ['dr1_resist_fan','fan_t2','護符の扇',{RES:2},'魔法への備えを補う扇。'],
  ['dr1_water_cloak','cloak_t2','水除けの外套',{'ELEM_RES:water':8},'水属性への耐性を持つ外套。'],
  ['dr1_mana_necklace','necklace_t2','清泉の首飾り',{MP:2},'MPを補う首飾り。'],
];

const STAR_TWO_ADDITIONS = [
  // 標準品の基礎性能を少し下げ、特定の敵・属性で選べるようにする。
  ['dr2_quarry_axe','axe_t4','石割りの斧',{'TYPE_BONUS:golem':12},'基礎威力を抑え、ゴーレムへの攻撃を強める斧。'],
  ['dr2_earth_gauntlet','heavy_arm_t4','土守りの籠手',{'ELEM_RES:earth':12},'基礎防御を抑え、地属性への耐性を高める重装腕防具。'],
  ['dr2_wind_hood','light_head_t4','風よけの頭巾',{'ELEM_RES:wind':12},'基礎性能を抑え、風属性への耐性を高める軽装頭防具。'],
];

// 旧の固有抽選からテーマを1つだけ引継ぐ。新方式で取得する個体にのみ保存する。
const RARITY_DROP_IDENTITY = {
  u_bounty_almiraj_new: { FIRST_SPD: 8 },
  u_bounty_oberon_new: { HEAL_POWER: 4 },
  u_bounty_grimgar_new: { COUNTER: 4 },
  u_stone_giant: { ALL_STATUS_RES: 6 },
  cr1_sword: { 'TYPE_BONUS:humanoid': 13 },
};

// #479 の初回導入。既存の通常装備から選ぶ経路・ID・名称は変えず、
// 新世代の遠征で取得する個体だけに基礎係数と固定効果を保存する。
const ROLE_IDENTITY_GENERATION = 1;
const ROLE_IDENTITY = [
  // 装備ID, ★, 基礎係数, 固定効果
  ['craft_greatsword_s6',6,.95,{'TYPE_BONUS:demon':14}],
  ['craft_katana_s6',6,.96,{FIRST_SPD:20}],
  ['craft_dagger_s6',6,.96,{LIFESTEAL:4}],
  ['craft_spear_s6',6,.96,{NORMAL_DMG:9}],
  ['craft_staff_s6',6,.96,{MP_SAVE:7}],
  ['craft_gun_s6',6,.98,{CRT:3}],
  ['craft_cloak_4_s6',6,.94,{EVA:5}],
  ['craft_cloak_6_s6',6,.94,{PHYS_CUT:4}],
  ['craft_heavy_head_s7',7,.95,{PHYS_CUT:5}],
  ['craft_medium_head_s7',7,.95,{FIRST_SPD:20}],
  ['craft_light_body_s7',7,.96,{HEAL_POWER:8}],
];

const NAMED_ADDITIONS = [
  // 敵, 元の固有品, 地点★, 名称, 固定効果
  ['map4_bounty_obsidurn','u_bounty_obsidurn_new',4,'黒曜ノクティス',{'ELEM_RES:dark':8}],
  ['map4_bounty_ashkarn','u_bounty_ashkarn_new',5,'熾火の大盾',{'ELEM_RES:fire':9}],
  ['map5_bounty_voldrant','u_bounty_voldrant_new',5,'試式ゼロバレル',{HIT:6}],
  ['map5_bounty_asmod','u_bounty_asmod_new',5,'抗蝕のアンチマジカ',{'VS_STATUS:curse':8}],
];

function register(data, def, overlay) {
  if (data.equipment.has(def.id)) throw new Error('追加装備のIDが重複：'+def.id);
  for (const key of Object.keys(def.intrinsicEffects ?? {})) {
    if (!data.affixV2?.registry.get(key)?.supported) throw new Error('追加装備の固定効果が不正：'+def.id+':'+key);
  }
  if (def.addedElement && !data.elements.has(def.addedElement)) throw new Error('追加装備の属性が不正：'+def.id);
  data.equipment.set(def.id,def);
  overlay.set(def.id,def);
}
const activeDefinition = (data,id) => armorAcquisitionDefinition(data,id) ?? individualDefinition(data,id);
const destination = (data,base) => base.armorStatus ? data.armorEquipment.definitions : data.individualEquipment.definitions;
const exclude = (effects,element) => [...Object.keys(effects),...(element ? ['ELEMENT:'+element] : [])];

export function installDropRefreshLineup(data) {
  if (data.dropRefreshNamedOverrides) return;
  const overrides = new Map();
  for (const [star,rows] of [[1,NORMAL_ADDITIONS],[2,STAR_TWO_ADDITIONS]])
  for (const [id,source,name,intrinsicEffects,recipeDescription,element] of rows) {
    const base = activeDefinition(data,source);
    if (base?.star!==star || base.unique) throw new Error(`★${star}追加装備の参照元が不正：${source}`);
    const addedElement = element ?? null;
    const weaponBase = base.slot==='weapon' ? craftAccess(data,base)?.recipe?.weaponBase ?? base.weaponBase : undefined;
    const def = { ...base,id,name,weaponBase,source:'ドロップ',unique:false,recipeId:undefined,recipeDescription,
      uniquePool:undefined,affixV2Unavailable:false,addedElement,intrinsicEffects,
      excludedCommonIds:exclude(intrinsicEffects,addedElement),dropBaseMultiplier:0.89,
      ...(base.armorStatus ? {armorStatus:'public',armorClassification:'generic'} : {individualStatus:'public',individualDrop:true}) };
    register(data,def,destination(data,base));
  }
  for (const [source,original,star,name,intrinsicEffects] of NAMED_ADDITIONS) {
    const base = activeDefinition(data,original);
    if (!base?.unique || !data.monsters.has(source)) throw new Error('賞金首の追加装備の参照元が不正：'+original);
    const id = original+'_s'+star;
    const excludedCommonIds = exclude(intrinsicEffects,base.addedElement);
    const uniquePool = Object.fromEntries(Object.entries(base.uniquePool ?? {}).filter(([key])=>!excludedCommonIds.includes(key)));
    // ★に依存する基礎値は新★の表を参照。元のID、★、効果は変更しない。
    const def = { ...base,id,name,source,star,itemLv:star*10+1,weaponBase:undefined,recipeId:undefined,
      intrinsicEffects,excludedCommonIds,uniquePool,dropBaseMultiplier:0.95,recipeDescription:'賞金首の固有装備。' };
    register(data,def,destination(data,base));
    overrides.set(source+':'+star,id);
  }
  data.dropRefreshNamedOverrides = overrides;
  data.dropRefreshFixedIdentity = new Map(Object.entries(RARITY_DROP_IDENTITY));
  for (const [id,effects] of data.dropRefreshFixedIdentity) {
    const def=activeDefinition(data,id);
    if (!def || Object.entries(effects).some(([key,value])=>
      def.uniquePool?.[key]!==value || Object.hasOwn(def.intrinsicEffects??{},key)))
      throw new Error('追加装備の個性は既存の固有候補から引き継ぐ：'+id);
  }
  const roleIdentity = new Map();
  for (const [id,star,baseMultiplier,fixed] of ROLE_IDENTITY) {
    const def=activeDefinition(data,id);
    const key=Object.keys(fixed)[0];
    // 上書きせず、属性・固定を持たない既存の通常品だけに役割を足す。
    if (roleIdentity.has(id) || !def || def.star!==star || def.unique || def.starterIssued || def.affixV2Unavailable ||
        !['weapon','cloak','head','body','arm','shield'].includes(def.slot) || def.addedElement ||
        (def.armorStatus ?? def.individualStatus)!=='public' ||
        Object.keys(def.intrinsicEffects??{}).length || Object.keys(craftAccess(data,def)?.recipe?.fixedEffects??{}).length ||
        Object.keys(fixed).length!==1 || !Number.isFinite(fixed[key]) || fixed[key]<=0 ||
        !data.affixV2?.registry.get(key)?.supported || !Number.isFinite(baseMultiplier) ||
        baseMultiplier<=0 || baseMultiplier>=1)
      throw new Error('通常装備の新世代の個性が不正：'+id);
    roleIdentity.set(id,{fixed,baseMultiplier});
  }
  data.dropRefreshRoleIdentity=roleIdentity;
  const v2 = installLineupV2(data,roleIdentity);
  data.dropRefreshRoleIdentityVersion = WEAPON_LINEUP;
  data.dropRefreshLineups = new Map([[ROLE_IDENTITY_GENERATION,roleIdentity],[2,v2],[WEAPON_LINEUP,v2]]);
}

const NEW_SHIELDS = {eqplan_s7_guard_shield:'shield_t7',eqplan_s7_bastion:'great_shield_t7'};

function installLineupV2(data,prior) {
  const next = new Map();
  const added = new Set();
  const addedStars = new Set();
  for (const [id,star,baseMultiplier,fixed,name,element,placement] of LINEUP_V2) {
    const template = placement==='new' ? NEW_SHIELDS[id] : id;
    let def = activeDefinition(data,template);
    if (next.has(id) || def?.star!==star || def.starterIssued || def.affixV2Unavailable ||
        !Number.isFinite(baseMultiplier) || baseMultiplier<=0 || baseMultiplier>1 ||
        (name!==null && !name?.trim()) ||
        (element && (def.slot!=='weapon' || !data.elements.has(element))) ||
        Object.entries(fixed??{}).some(([key,value])=>!Number.isFinite(value) || !data.affixV2?.registry.get(key)?.supported))
      throw new Error('銘柄の第2世代データが不正：'+id);
    if (placement) {
      if (def.unique || (placement==='reissue' && !['legacy_only','deferred'].includes(def.armorStatus??def.individualStatus)))
        throw new Error('銘柄の追加・再配置が不正：'+id);
      if (placement==='new') {
        // 保存参照には登録しても旧抽選や従来の基礎コホートには加えない。
        def={...def,id,name,source:null,recipeId:undefined,uniquePool:undefined,armorStatus:'deferred'};
        register(data,def,destination(data,def));
      }
      added.add(id);
      addedStars.add(star);
    }
    const v1 = prior.get(id);
    next.set(id,{
      ...(fixed?{fixed:v1?.fixed??fixed}:{}),
      baseMultiplier:v1?.baseMultiplier??baseMultiplier,name,element,
    });
  }
  data.dropRefreshLineupAdditions = added;
  data.dropRefreshLineupAdditionStars = addedStars;
  return next;
}

// New minting only. Old owned gear uses its saved modifiers and the
// original underlying master even when its ID is reintroduced into a pool.
export function dropMintDefinition(data,def,generation) {
  const role=data.dropRefreshLineups?.get(generation)?.get(def?.id);
  return !role ? def : {...def,
    name:role.name??def.name,
    addedElement:role.element??def.addedElement,
    excludedCommonIds:[...new Set([...(def.excludedCommonIds??[]),...(role.element?['ELEMENT:'+role.element]:[])])],
  };
}
