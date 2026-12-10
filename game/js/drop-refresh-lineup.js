// 不足している通常装備と、別★にも出現する賞金首の地点別固有品。
import { craftAccess } from './craft-access.js?v=rarity-release-1';
import { armorAcquisitionDefinition, individualDefinition } from './individual-equipment.js?v=rarity-release-1';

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

// 再利用する同★標準品は変更せず、落ちる選択肢だけ追加する。
// 属性・状態異常の対策は踏破前にも使える通常品に置く。
const MID_STAR_ADDITIONS = {
  3: [
    ['dr3_beast_greatsword','greatsword_t6','獣狩りの大剣',{'TYPE_BONUS:beast':13},'獣に強い代わりに基礎威力を抑えた大剣。'],
    ['dr3_highwind_bow','bow_t6','峡風の弓',{HIT:8},'風の強い山道でも狙いやすい弓。'],
    ['dr3_shell_bow','bow_t6','殻砕きの弓',{DEF_PIERCE:9},'硬い殻や装甲を持つ相手を狙う弓。'],
    ['dr3_tide_hammer','hammer_t6','潮打ちの鎚',{},'通常攻撃に水属性を加える鎚。','water'],
    ['dr3_tidal_cuirass','heavy_body_t6','潮壁の胸甲',{'ELEM_RES:water':14},'水属性対策の重装胴防具。'],
    ['dr3_pass_hood','medium_head_t6','風切りの鉢金',{'ELEM_RES:wind':14},'風属性対策の中装頭防具。'],
    ['dr3_shell_shield','shield_t3','珊瑚の盾',{'ELEM_RES:pierce':14},'突属性対策の盾。'],
    ['dr3_rock_bastion','great_shield_t3','崖守りの大盾',{'ELEM_RES:blunt':14},'打属性対策の大盾。'],
    ['dr3_salt_cloak','cloak_t6','潮除けの外套',{'ELEM_RES:water':14},'水属性対策のマント。'],
    ['dr3_clear_ring','ring_t6','澄心の指輪',{'STATUS_RES:confusion':18},'混乱耐性を優先した指輪。'],
    ['dr3_ebb_charm','charm_t6','引き潮のお守り',{'ELEM_RES:water':14},'水属性対策のお守り。'],
    ['dr3_wake_charm','charm_t6','潮目覚めのお守り',{'STATUS_RES:sleep':18},'睡眠耐性を優先したお守り。'],
  ],
  4: [
    ['dr4_cinder_katana','katana_t8','火花の刀',{},'通常攻撃に火属性を加える刀。','fire'],
    ['dr4_quiet_staff','staff_t8','静謐の杖',{MP_SAVE:6},'MPを節約し、長い戦闘に備える杖。'],
    ['dr4_obsidian_tome','tome_t8','黒曜の魔導書',{'ELEM_DMG:earth':12},'地属性の魔法を強める魔導書。'],
    ['dr4_ash_helm','heavy_head_t8','灰降りの兜',{'ELEM_RES:fire':16},'火属性対策の重装頭防具。'],
    ['dr4_pressure_mail','heavy_body_t8','水圧守りの甲冑',{'ELEM_RES:water':16},'水属性対策の重装胴防具。'],
    ['dr4_glass_gauntlet','heavy_arm_t8','硝石の籠手',{'ELEM_RES:slash':16},'斬属性対策の重装腕防具。'],
    ['dr4_clean_hood','medium_head_t8','煤払いの革兜',{'STATUS_RES:blind':22},'暗闇耐性を優先した中装頭防具。'],
    ['dr4_glass_bracer','medium_arm_t8','黒玻璃の腕巻き',{'ELEM_RES:earth':16},'地属性対策の中装腕防具。'],
    ['dr4_echo_hat','light_head_t8','残響の帽子',{'STATUS_RES:silence':22},'沈黙耐性を優先した軽装頭防具。'],
    ['dr4_spring_gloves','light_arm_t8','泉糸の手袋',{HEAL_RECEIVED:8},'受ける回復を補う軽装腕防具。'],
    ['dr4_vent_cloak','cloak_t8','火口風のケープ',{'ELEM_RES:fire':16},'火属性対策のマント。'],
    ['dr4_mist_ring','ring_t8','霞見の指輪',{'STATUS_RES:blind':22},'暗闇耐性を優先した指輪。'],
    ['dr4_current_bracelet','bracelet_t8','流紋の腕輪',{'ELEM_RES:water':16},'水属性対策の腕輪。'],
    ['dr4_spark_bracelet','bracelet_t8','散火の腕輪',{'STATUS_RES:burn':22},'火傷耐性を優先した腕輪。'],
  ],
};

// 旧の固有抽選からテーマを1つだけ引継ぐ。新方式で取得する個体にのみ保存する。
const RARITY_DROP_IDENTITY = {
  u_bounty_almiraj_new: { FIRST_SPD: 8 },
  u_bounty_oberon_new: { HEAL_POWER: 4 },
  u_bounty_grimgar_new: { COUNTER: 4 },
  u_stone_giant: { ALL_STATUS_RES: 6 },
  cr1_sword: { 'TYPE_BONUS:humanoid': 13 },
};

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
  for (const [star,rows] of [[1,NORMAL_ADDITIONS],[2,STAR_TWO_ADDITIONS],...Object.entries(MID_STAR_ADDITIONS).map(([key,rows])=>[Number(key),rows])])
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
}
