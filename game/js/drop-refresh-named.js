// Only rewards from a new expedition use these rates. Authored targets are keyed
// by both enemy and area ★; encounter level and an unrelated elite prefix never
// cause the same species to drop equipment at a different tier.
import { armorAcquisitionDefinition, individualDefinition } from './individual-equipment.js?v=ultimate-rarity-2';

export const NAMED_DROP_GENERATION = 2;
export const usesNamedRates = generation => generation === 1 || generation === 2;
export const NAMED_DROP_RATES = Object.freeze({
  normal: .05, strong: .10, seasonal: .20, midboss: .45, boss: .65, bounty: 1,
});
// Rare weighted alternative at the foundry already costs a long hunt. Don’t
// multiply that item-selection cost by another miss chance for the same enemy.
export const namedDropRate = (role,monsterId,rates=NAMED_DROP_RATES) =>
  rates===NAMED_DROP_RATES && monsterId==='map5_foundry_bastion' ? 1 : rates[role];
export const EXTRA_NAMED_TARGETS = [
  // Enemy, authored role, template, new stable ID, name, signature.
  ['nut_squirrel','normal','charm_t2','nd_squirrel_charm','スクルの木の実のお守り',{RES:2}],
  ['pollen_bug','seasonal','ring_t2','nd_pollen_ring','ポルニルの花粉指輪',{'VS_STATUS:blind':8}],
  ['snow_hare','seasonal','cloak_t2','nd_snow_hare_cloak','ネヴェルの雪毛マント',{FIRST_SPD:7}],
  ['map3_pearl_klav','strong','shield_t3','nd_klav_shield','クラーヴの甲殻盾',{PHYS_CUT:3}],
  ['map4_obsid_sord','strong','bracelet_t8','nd_sord_bracelet','ソルドの黒曜腕輪',{'ELEM_RES:fire':7}],
  ['map4_den_ohrun','strong','cloak_t12','nd_ohrun_cloak','オールンの竜鱗マント',{RES:8}],
];
const PROMOTED_BOUNTY_TARGETS = [
  ['wandering_armor','bounty','heavy_body_t4','nd_revenant_armor','亡霊騎士の重鎧',{PHYS_CUT:4}],
  ['thunderbird','bounty','cloak_t6','nd_thunderbird_cloak','雷鳥の羽衣',{'ELEM_RES:thunder':15}],
];

function registerNamedDrops(data, targets) {
  const sources = new Map();
  for (const [monster,role,template,id,name,intrinsicEffects] of targets) {
    const armor = armorAcquisitionDefinition(data,template);
    const base = armor ?? individualDefinition(data,template);
    if (!base || base.unique || Object.keys(base.intrinsicEffects ?? {}).length ||
        data.monsterMaterialDrops.drops.get(monster)?.role !== role || data.equipment.has(id) ||
        Object.keys(intrinsicEffects).some(key => !data.affixV2.registry.get(key)?.supported))
      throw Error('敵固有装備の設定が不正です：'+id);
    const def = {
      ...base,id,name,source:monster,unique:true,recipeId:undefined,uniquePool:{},
      intrinsicEffects,excludedCommonIds:Object.keys(intrinsicEffects),
      recipeDescription:`${data.monsters.get(monster).name}から入手できる固有装備。`,
      dropBaseMultiplier:.94,
      ...(armor ? {armorStatus:'public',armorClassification:'unique'} : {individualStatus:'public',individualDrop:false}),
    };
    data.equipment.set(id,def);
    (armor ? data.armorEquipment : data.individualEquipment).definitions.set(id,def);
    sources.set(monster+':'+def.star,{def,role});
  }
  return sources;
}

export function installExtraNamedDrops(data) {
  data.extraNamedDrops = registerNamedDrops(data, EXTRA_NAMED_TARGETS);
}

// 季節廃止で賞金首になった2体。旧配置の装備表や通常敵の追加抽選には混ぜない。
export function installPromotedBountyDrops(data) {
  if (!data.extraNamedDrops || !data.armorEquipment) return;
  data.equipment = new Map(data.equipment);
  data.armorEquipment = {...data.armorEquipment, definitions:new Map(data.armorEquipment.definitions)};
  data.promotedBountyDrops = registerNamedDrops(data, PROMOTED_BOUNTY_TARGETS);
}
