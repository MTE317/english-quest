import { siteDropGroups } from './fixed-drop-sites.js';
import { FIXED_EQUIPMENT_SCHEMA, validateEquipmentStar, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { DROP_REVISION, FIXED_DROP_CATEGORIES, FIXED_ROLE_QUALITY, fixedDropDistribution, rollFixedEquipmentDrops } from './fixed-equipment-drops.js?v=loot-search-1';
import { matchesDropFocus } from './fixed-equipment-focus.js';
import { dungeonProfileV4 } from './affix-design-v4.js';

export const fixedEquipmentRun = state => state?.fixedEquipmentSchema===FIXED_EQUIPMENT_SCHEMA;
// Retired equipment-specific materials cannot enter a new fixed save.
export const retiredFixedEquipmentMaterial = id => /^(equipment_stone_|imprint_stone_|enhancement_stone_|mana_star_|rarity_crystal_|rarity_transfer_crystal$|rarity_promotion_crystal$|enchant_powder$|star_luck_crystal_)/.test(id);
const roles=Object.keys(FIXED_ROLE_QUALITY);
export function fixedVictoryRole(defeatedRoles) {
  let rank=-1;
  for(const role of defeatedRoles){
    const i=roles.indexOf(role);
    if(i<0)throw Error('戦利品の敵区分が不正です');
    rank=Math.max(rank,i);
  }
  return rank<0?null:roles[rank];
}
export { DROP_REVISION };
export const hasIndividualDropRevision = revision => [6,7,8,DROP_REVISION].includes(revision);
export const hasGroupDropRevision = revision => revision === 4 || revision === 5 || hasIndividualDropRevision(revision);

export function fixedSiteForNode(star,siteId) {
  validateEquipmentStar(star);
  return { star, siteId, revision: DROP_REVISION, groups: siteDropGroups(siteId) };
}

// Keep saved pre-revision-4 runs on their paid rules and original RNG sequence.
export function fixedDropSite(star,siteId,category=null) {
  validateEquipmentStar(star);
  if(typeof siteId!=='string'||!siteId||category!==null&&(typeof category!=='string'||!Object.hasOwn(FIXED_DROP_CATEGORIES,category)))throw Error('固定装備の地点が不正です。');
  return {star,siteId,category,revision:3};
}
// 出発時と復元時で、地点を移ると絞り込みの対象がなくなる場合も同じ扱いにする。
export function legacyFixedSiteForNode(catalog, star, siteId, focus) {
  const site = fixedDropSite(star, siteId, dungeonProfileV4(siteId)?.category ?? null);
  if (focus && catalog.atStar(star).some(row => matchesDropFocus(row, focus))) site.focus = focus;
  return site;
}

const validRng = value => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
export function assertFixedRewardRng(run) {
  if (!validRng(run.rng)) throw Error('遠征の乱数状態が不正です。');
  if (!validRng(run.fixedEquipmentRng)) throw Error('固定装備の乱数状態が不正です。');
  // 抽選世代3以降は出発時に必ず魔石素材の専用乱数を持つ。導入前の遠征だけ従来の補完を許す。
  if (run.magicStoneRewardRng === undefined && run.fixedEquipmentDropSite?.revision !== 3 && !hasGroupDropRevision(run.fixedEquipmentDropSite?.revision)) return;
  if (!validRng(run.magicStoneRewardRng)) throw Error('魔石素材の乱数状態が不正です。');
}
export function fixedDropOptionsForRun(run,siteId,star,role) {
  const p=run?.fixedEquipmentDropSite;
  if(!fixedEquipmentRun(run)||p?.siteId!==siteId||p.star!==star)throw Error('固定装備の遠征スナップショットが不正です。');
  if (hasGroupDropRevision(p.revision)) {
    const expected = siteDropGroups(siteId);
    if (p.category !== undefined || p.focus !== undefined || run.equipmentFocus !== undefined ||
        !Array.isArray(p.groups) || p.groups.length !== expected.length ||
        expected.some((key,i) => key !== p.groups[i]))
      throw Error('固定装備の地点補正が一致しません。');
    return {star,role,siteId,independent:p.revision>=5,trialRevision:p.revision};
  }
  if (p.groups !== undefined || (p.revision != null && ![1,2,3].includes(p.revision)))
    throw Error('固定装備の抽選世代が不正です。');
  fixedDropSite(star,siteId,p.category);
  return {star,role,legacy:true,previous:p.revision==null,siteCategory:p.category,
    oldPool:p.revision!==3,focus:p.revision===3?p.focus??null:null};
}
// Preserve the existing rare-equipment encounter's three extra items. A4 did
// not finalize this special reward; staged conservative choice = boss quality,
// same-star generic pool, no site, focus, quantity or quality boost.
export function rollFixedRareEquipment(catalog,star,rng,oldPool=false,legacy=oldPool) {
  if(catalog?.noQualityV1===true)return [];
  const models=fixedDropDistribution(catalog,star,star,{oldPool,legacy}), weights=FIXED_ROLE_QUALITY.boss;
  const pick=(rows,weight)=>{
    let draw=rng();
    if(!Number.isFinite(draw)||draw<0||draw>=1)throw Error('装備抽選乱数が不正です。');
    for(const row of rows){draw-=weight(row);if(draw<0)return row;}
    return rows.at(-1);
  };
  return Array.from({length:3},()=>({id:pick(models,r=>r.probability).id,quality:pick([0,1,2,3],q=>weights[q])}));
}
export function fixedVictoryEquipmentDescriptors(catalog,run,siteId,star,defeatedRoles,rng,{rareEquipment=false,lootSearch=false}={}) {
  if(catalog?.noQualityV1===true)return [];
  const roles=Array.isArray(defeatedRoles)?defeatedRoles:defeatedRoles===null?[]:[defeatedRoles];
  const highest=fixedVictoryRole(roles);
  const options=fixedDropOptionsForRun(run,siteId,star,highest);
  const targets=hasIndividualDropRevision(run.fixedEquipmentDropSite.revision)?roles:highest===null?[]:[highest];
  return [...targets.flatMap(role=>rollFixedEquipmentDrops(catalog,{...options,role,lootSearch:lootSearch&&hasIndividualDropRevision(run.fixedEquipmentDropSite.revision)},rng)),
    ...(rareEquipment?rollFixedRareEquipment(catalog,star,rng,options.oldPool,options.legacy):[])];
}
export function assertFixedParty(data,game,run=null) {
  const noQuality=data.craftingNoQualityV1===true;
  if(noQuality!==(game.craftingNoQualityV1===true)||(run&&noQuality!==(run.craftingNoQualityV1===true)))
    throw Error('品質廃止の検証セーブは専用です。既存の進行データは変更せず、別の新規セーブで確認してください。');
  if(!fixedEquipmentRun(game))throw Error('固定装備専用の新規セーブが必要です。');
  if(data.fixedEquipmentCatalog?.schema!==FIXED_EQUIPMENT_SCHEMA||!data.fixedEquipmentHpMp)
    throw Error('固定装備のマスターが未読込です。');
  if(game.party.some(m=>m.equipmentSchema!==FIXED_EQUIPMENT_SCHEMA))throw Error('新旧装備の混在はできません。');
  if(run&&!fixedEquipmentRun(run))throw Error('新旧遠征の混在はできません。');
  for(const stock of [game.storage?.materials,run?.backpack?.materials].filter(Boolean))
    if(Object.keys(stock).some(retiredFixedEquipmentMaterial))throw Error('廃止済みの装備素材が混在しています。');
  // 装備中の空き枠だけを除く。所持品・遠征袋の空要素は破損として扱う。
  const equipped = game.party.flatMap(m => Object.values(m.equip ?? {})).filter(g => g != null);
  const gear = [...equipped, ...(game.storage?.gear ?? []), ...(run?.backpack?.gear ?? [])];
  if(gear.some(g=>!isFixedEquipmentGear(g)||!data.fixedEquipmentCatalog.get(g.id)||!Number.isInteger(g.quality)||g.quality<0||g.quality>3||((noQuality||data.fixedEquipmentCatalog.get(g.id)?.bossUnique)&&g.quality!==0)))
    throw Error('新旧装備の混在または不正な品質です。');
  return gear;
}
