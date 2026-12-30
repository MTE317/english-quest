import { FIXED_EQUIPMENT_SCHEMA, validateEquipmentStar, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { FIXED_DROP_CATEGORIES, FIXED_ROLE_QUALITY, fixedDropDistribution, rollFixedEquipmentDrops } from './fixed-equipment-drops.js?v=fixed-equipment-v1';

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
export function fixedDropSite(star,siteId,category=null) {
  validateEquipmentStar(star);
  if(typeof siteId!=='string'||!siteId||category!==null&&!Object.hasOwn(FIXED_DROP_CATEGORIES,category))throw Error('固定装備の地点が不正です。');
  return {star,siteId,category,revision:3};
}
export function fixedDropOptionsForRun(run,siteId,star,role) {
  const p=run?.fixedEquipmentDropSite;
  if(!fixedEquipmentRun(run)||p?.siteId!==siteId||p.star!==star)throw Error('固定装備の遠征スナップショットが不正です。');
  fixedDropSite(star,siteId,p.category);
  return {star,role,previous:p.revision==null,siteCategory:p.category,
    oldPool:p.revision!==3,focus:p.revision===3?p.focus??null:null};
}
// Preserve the existing rare-equipment encounter's three extra items. A4 did
// not finalize this special reward; staged conservative choice = boss quality,
// same-star generic pool, no site, focus, quantity or quality boost.
export function rollFixedRareEquipment(catalog,star,rng,oldPool=false) {
  const models=fixedDropDistribution(catalog,star,star,{oldPool}), weights=FIXED_ROLE_QUALITY.boss;
  const pick=(rows,weight)=>{
    let draw=rng();
    if(!Number.isFinite(draw)||draw<0||draw>=1)throw Error('装備抽選乱数が不正です。');
    for(const row of rows){draw-=weight(row);if(draw<0)return row;}
    return rows.at(-1);
  };
  return Array.from({length:3},()=>({id:pick(models,r=>r.probability).id,quality:pick([0,1,2,3],q=>weights[q])}));
}
export function fixedVictoryEquipmentDescriptors(catalog,run,siteId,star,role,rng,{rareEquipment=false}={}) {
  const options=fixedDropOptionsForRun(run,siteId,star,role);
  return [...(role===null?[]:rollFixedEquipmentDrops(catalog,options,rng)),
    ...(rareEquipment?rollFixedRareEquipment(catalog,star,rng,options.oldPool):[])];
}
export function assertFixedParty(data,game,run=null) {
  if(!fixedEquipmentRun(game))throw Error('固定装備専用の新規セーブが必要です。');
  if(data.fixedEquipmentCatalog?.schema!==FIXED_EQUIPMENT_SCHEMA||!data.fixedEquipmentHpMp)
    throw Error('固定装備のマスターが未読込です。');
  if(game.party.some(m=>m.equipmentSchema!==FIXED_EQUIPMENT_SCHEMA))throw Error('新旧装備の混在はできません。');
  if(run&&!fixedEquipmentRun(run))throw Error('新旧遠征の混在はできません。');
  for(const stock of [game.storage?.materials,run?.backpack?.materials].filter(Boolean))
    if(Object.keys(stock).some(retiredFixedEquipmentMaterial))throw Error('廃止済みの装備素材が混在しています。');
  const gear=[...game.party.flatMap(m=>Object.values(m.equip??{})),...(game.storage?.gear??[]),...(run?.backpack?.gear??[])].filter(Boolean);
  if(gear.some(g=>!isFixedEquipmentGear(g)||!data.fixedEquipmentCatalog.get(g.id)||!Number.isInteger(g.quality)||g.quality<0||g.quality>3))
    throw Error('新旧装備の混在または不正な品質です。');
}
