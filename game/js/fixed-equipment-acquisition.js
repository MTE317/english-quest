import { FIXED_EQUIPMENT_SCHEMA, validateEquipmentStar, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { FIXED_DROP_CATEGORIES, FIXED_ROLE_QUALITY, fixedDropDistribution, rollFixedEquipmentDrops } from './fixed-equipment-drops.js?v=fixed-equipment-v1';

export const fixedEquipmentRun = state => state?.fixedEquipmentSchema===FIXED_EQUIPMENT_SCHEMA;
// Retired equipment-specific materials cannot enter a new fixed save.
export const retiredFixedEquipmentMaterial = id => /^(equipment_stone_|imprint_stone_|enhancement_stone_|mana_star_|rarity_crystal_|rarity_transfer_crystal$|rarity_promotion_crystal$|enchant_powder$|star_luck_crystal_)/.test(id);
export const FIXED_CONTROL_KEYS=Object.freeze(['search','precise','quantity','quality']);
const grades=['low','mid','high'], gradeNames=['下級','中級','上級'];
const baseIncome=[1800,3600,6500,12000,20000,27000,47000,68000,100000,130000,235000,305000];
const grade=star=>Math.floor((validateEquipmentStar(star)-1)/4);
export const fixedExplorationId=star=>'exploration_crystal_'+grades[grade(star)];
export const fixedQualityMaterialId=star=>'star_luck_'+grades[grade(star)];
export const FIXED_CONTROL_MATERIALS=Object.freeze(grades.map((g,i)=>Object.freeze({
  id:'exploration_crystal_'+g,name:'探索の結晶（'+gradeNames[i]+'）',rank:i+1,kind:'rarity_crystal',stoneType:'exploration',grade:i,
  description:'同じ★帯の装備詳細探索・数量上昇に使用（売却不可）'
})));
const roles=Object.keys(FIXED_ROLE_QUALITY);
const rates=Object.freeze({exploration:[.22,.38,.58,.80,1],quality:[.05,.08,.25,.40,.35]});
export function fixedVictoryRole(defeatedRoles) {
  let rank=-1;
  for(const role of defeatedRoles){
    const i=roles.indexOf(role);
    if(i<0)throw Error('戦利品の敵区分が不正です');
    rank=Math.max(rank,i);
  }
  return rank<0?null:roles[rank];
}
export function fixedControlFocus(entry) {
  const t=entry.target??{};
  if(!['search','precise'].includes(entry.key)||!Object.hasOwn(FIXED_DROP_CATEGORIES,t.category))
    throw Error('装備探索の対象を指定してください。');
  if(entry.key==='search'){
    if(t.kind!==undefined||t.part!==undefined)throw Error('大分類探索に個別の対象を指定できません。');
    return {mode:'category',category:t.category};
  }
  if(typeof t.kind!=='string'||t.category==='cloak'||(t.part!==undefined&&(t.category!=='armor'||!['head','body','arm'].includes(t.part))))
    throw Error('詳細探索の対象が不正です。');
  return {mode:'precise',category:t.category,subtype:t.kind,...(t.part===undefined?{}:{slot:t.part})};
}
export function fixedControlRequirement(catalog,{star,plannedBattles,cleared,baseSale,expectedGear},entry) {
  validateEquipmentStar(star);
  if(!Number.isSafeInteger(plannedBattles)||plannedBattles<1)throw Error('予定戦闘数が不正です。');
  if(!FIXED_CONTROL_KEYS.includes(entry?.key)||entry.stone!==undefined||entry.essence!==undefined)throw Error('固定装備の追加効果が不正です。');
  const key=entry.key;
  let material=null;
  if(key==='search'||key==='precise'){
    const focus=fixedControlFocus(entry);
    // Same validator as the real roll, including the presence of a target on the current star.
    fixedDropDistribution(catalog,star,star,{focus});
    if(key==='precise')material={id:fixedExplorationId(star),count:1};
  }else{
    if(entry.target!==undefined)throw Error('この効果に対象指定はありません。');
    if(key==='quality'){
      if(!cleared)throw Error('品質上昇は踏破済みの地点で使用できます。');
      material={id:fixedQualityMaterialId(star),count:1};
    }else {
      if(!Number.isSafeInteger(baseSale)||baseSale<1||!Number.isSafeInteger(expectedGear*4)
        ||expectedGear<plannedBattles||expectedGear>plannedBattles*3)throw Error('数量上昇の基準額が不正です。');
      // 60% of expected +0 sales, rounded up to 10 G. Work in quarter-items.
      const gold=Math.ceil(baseSale*(expectedGear*4)*3/200)*10;
      return {gold,material:{id:fixedExplorationId(star),count:3}};
    }
  }
  const coefficient={search:.02,precise:.06,quality:.10}[key];
  const gold=Math.max(10,Math.round(baseIncome[star-1]*coefficient*plannedBattles/50)*10);
  return {gold,material};
}
export function fixedDropSite(star,siteId,category=null) {
  validateEquipmentStar(star);
  if(typeof siteId!=='string'||!siteId||category!==null&&!Object.hasOwn(FIXED_DROP_CATEGORIES,category))throw Error('固定装備の地点が不正です。');
  return {star,siteId,category,revision:2};
}
export function fixedDropOptionsForRun(run,siteId,star,role) {
  const p=run?.fixedEquipmentDropSite;
  if(!fixedEquipmentRun(run)||p?.siteId!==siteId||p.star!==star)throw Error('固定装備の遠征スナップショットが不正です。');
  fixedDropSite(star,siteId,p.category);
  const effects=run.adventureSiteV4===siteId?run.adventureEffectsV4??[]:[];
  const search=effects.filter(e=>e.key==='search'||e.key==='precise');
  if(search.length>1||effects.filter(e=>e.key==='quantity').length>1||effects.filter(e=>e.key==='quality').length>1)
    throw Error('固定装備の効果が重複しています。');
  return {star,role,previous:p.revision==null,siteCategory:p.category,focus:search.length?fixedControlFocus(search[0]):null,
    quantity:effects.some(e=>e.key==='quantity'),quality:effects.some(e=>e.key==='quality')};
}
// These rolls stay in the independent material stream, never equipment RNG.
export function rollFixedControlMaterials(star,role,rng,{rareCrystal=false}={}) {
  const out={}, i=roles.indexOf(role);
  if(role!==null&&i<0)throw Error('戦利品の敵区分が不正です。');
  if(i>=0){
    if(rng()<rates.exploration[i])out[fixedExplorationId(star)]=1;
    if(rng()<rates.quality[i])out[fixedQualityMaterialId(star)]=role==='bounty'?2:1;
  }
  if(rareCrystal)out[fixedQualityMaterialId(star)]=(out[fixedQualityMaterialId(star)]??0)+2;
  return out;
}
export function rollFixedClearExploration(star,first,rng) {
  const count=Number(rng()<.40)+Number(first===true);
  return count?{[fixedExplorationId(star)]:count}:{};
}
// Preserve the existing rare-equipment encounter's three extra items. A4 did
// not finalize this special reward; staged conservative choice = boss quality,
// same-star generic pool, no site, focus, quantity or quality boost.
export function rollFixedRareEquipment(catalog,star,rng) {
  const models=fixedDropDistribution(catalog,star), weights=FIXED_ROLE_QUALITY.boss;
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
    ...(rareEquipment?rollFixedRareEquipment(catalog,star,rng):[])];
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
