import { LOOT_SEARCH_RATE } from './loot-search.js?v=loot-search-1';
import { PUBLIC_IMPRINT_SALE, PUBLIC_CORE_SALE, PUBLIC_JEWEL_SALE, PUBLIC_MAGIC_CRAFT_FEES, publicUniqueSale } from './public-gold-economy.js';
// B-1〜3: magic-stone materials use their own live source tables and reward rules.
import { MAGIC_STONE_UNIQUE_MATERIALS } from './magic-stone-unique-data.js';
import { MAGIC_STONE_IMPRINTS, MAGIC_STONE_SITE_IMPRINTS } from './magic-stone-imprint-data.js';
const bands=['low','mid','high'], ranks=['下級','中級','上級'];
export const magicCoreId=star=>'ms_core_'+bands[Math.floor((star-1)/4)];
const material=(id,name,rank,description,stoneType,sellPrice)=>{
 if(!Number.isSafeInteger(sellPrice)||sellPrice<=0)throw Error('魔石素材の売価が未設定：'+id);
 return Object.freeze({id,name,rank,kind:'magic_stone_material',sellable:true,sellPrice,description,stoneType});
};
export const MAGIC_IMPRINT_MATERIALS=Object.freeze(MAGIC_STONE_IMPRINTS.map(row=>material(row.id,row.name,1,'魔石制作に使用','magic_imprint',PUBLIC_IMPRINT_SALE[row.firstStar-1])));
const imprintByEffect=new Map(MAGIC_STONE_IMPRINTS.map(row=>[row.effectId,row.id]));
export function magicSiteImprints(siteId){
  return (MAGIC_STONE_SITE_IMPRINTS[siteId]??[]).map(effectId=>{
    const id=imprintByEffect.get(effectId);
    if(!id)throw Error('刻印石の効果IDが不正です。');
    return id;
  });
}
export function magicStarImprints(data,star) {
  const ids=new Set(data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).flatMap(n=>magicSiteImprints(n.id)));
  if(!ids.size)throw Error('対象★の刻印石がありません。');
  return [...ids];
}
export function pickMagicSiteImprint(siteId,rng){
  const ids=magicSiteImprints(siteId);
  if(!ids.length)throw Error('地点の刻印石候補がありません。');
  return ids[Math.floor(rng()*ids.length)];
}
export const MAGIC_CORE_REPEAT_RATES=Object.freeze([[.5,1],[.45,4],[.4,9]].map(Object.freeze));
// 初踏破は等級ごとの確定報酬のみ。再踏破の乱数は消費しない。
export const firstMagicCoreCount=star=>Math.ceil(star/4);
export function rollMagicClearCores(star,first,rng){
  if(first)return firstMagicCoreCount(star);
  const [chance,count]=MAGIC_CORE_REPEAT_RATES[Math.floor((star-1)/4)];
  return rng()<chance?count:0;
}
// Uses the expedition clone while settling a victory. The attempted flag is
// written even when the independent bounty-core roll fails.
export function rollMagicBountyCore(run,enemies,rng,previousRng=null){
  if(run.magicStoneBountyCoreRolled||!enemies.some(e=>e.bounty&&!e.fled&&(e.hp<=0||e.statuses?.petrify)))return 0;
  run.magicStoneBountyCoreRolled=true;
  // Preserve the previous expedition RNG position; it never pays a core.
  if(previousRng&&previousRng!==rng)previousRng();
  return rng()<.5?1:0;
}
export const MAGIC_CORE_MATERIALS=Object.freeze(bands.map((band,i)=>material('ms_core_'+band,ranks[i]+'魔石原石',i+1,'該当★帯の踏破・賞金首討伐で入手。魔石制作に使用','magic_core',PUBLIC_CORE_SALE[i])));
export const MAGIC_UNIQUE_MATERIALS=Object.freeze(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>material(row.id,row.name,bands.indexOf(row.tier)+1,'敵固有の魔石制作素材','magic_unique',publicUniqueSale(row))));
const uniqueByEnemy=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>[row.enemyId,row]));
export const magicUniqueSource=enemyId=>uniqueByEnemy.get(enemyId)??null;
export function rollMagicUniqueMaterials(star,enemies,rng,{perEnemy=false,lootSearch=false}={}){
 const result={},seen=new Set();
 for(const enemy of enemies){
  if(enemy.fled||enemy.hp>0&&!enemy.statuses?.petrify||!perEnemy&&seen.has(enemy.id))continue;seen.add(enemy.id);
  const row=magicUniqueSource(enemy.id);
  if(row&&rng()<(lootSearch?LOOT_SEARCH_RATE:row.chance))result[row.id]=(result[row.id]??0)+1;
 }
 return result;
}
export async function installMagicStoneEconomy(data){
 const { MAGIC_STONE_RECIPES }=await import('./magic-stone-recipe-data.js?v=loot-search-1');
 const { createMagicStoneRecipeCatalog }=await import('./magic-stone-transactions.js');
 data.materials=new Map([...data.materials].filter(([id])=>!isRetiredFixedMaterial(id)));
 for(const row of [...MAGIC_IMPRINT_MATERIALS,...MAGIC_CORE_MATERIALS,...MAGIC_UNIQUE_MATERIALS])data.materials.set(row.id,row);
 // The reviewed ingredient assignment is unchanged; public fees override its historical gold field.
 for(const [id,row] of data.materials)if(row.stoneType==='jewel'&&id.startsWith('adventure_jewel_')){
  data.materials.set(id,{...row,sellable:true,sellPrice:id==='adventure_jewel_bounty'?PUBLIC_JEWEL_SALE.bounty:PUBLIC_JEWEL_SALE.ordinary,description:'冒険追加効果に使用（全★共通）'});
 }
 const recipes=createMagicStoneRecipeCatalog(MAGIC_STONE_RECIPES.map(row=>({...row,gold:PUBLIC_MAGIC_CRAFT_FEES[row.itemId.split('_').at(-1)]})));
 for(const row of MAGIC_STONE_RECIPES)for(const option of row.options)for(const m of option)if(!data.materials.has(m.id))throw Error('魔石制作素材が未登録：'+m.id);
 data.magicStoneRecipesV1=recipes;
 return data;
}
const activeMagicMaterialIds=new Set([...MAGIC_IMPRINT_MATERIALS,...MAGIC_UNIQUE_MATERIALS].map(row=>row.id));
export const isRetiredFixedMaterial=id=>/^(?:exploration_crystal|star_luck)_(?:low|mid|high)$/.test(id)||/^(equipment_stone_|imprint_stone_|enhancement_stone_star_)/.test(id)
  ||/^(ms_imprint_|ms_unique_)/.test(id)&&!activeMagicMaterialIds.has(id);
