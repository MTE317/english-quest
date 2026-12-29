// Material integration for the fixed equipment generation. Rates are the B V3
// approved candidates (B4 corrects unavailable source rows), not new balance.
import { MAGIC_STONE_UNIQUE_MATERIALS } from './magic-stone-unique-data.js';
import { STONE_V3 } from './adventure-stones-v3.js';
export const magicImprintId=family=>'ms_imprint_'+family.replace(':','_');
const bands=['low','mid','high'], ranks=['下級','中級','上級'];
export const magicCoreId=star=>'ms_core_'+bands[Math.floor((star-1)/4)];
const material=(id,name,rank,description,stoneType)=>Object.freeze({id,name,rank,kind:'magic_stone_material',sellable:false,description,stoneType});
export const MAGIC_IMPRINT_MATERIALS=Object.freeze(Object.entries(STONE_V3.imprintNames).map(([family,name])=>material(magicImprintId(family),name+'の刻印石',1,'魔石制作に使用（売却不可）','magic_imprint')));
export const MAGIC_CORE_MATERIALS=Object.freeze(bands.map((band,i)=>material('ms_core_'+band,ranks[i]+'魔石原石',i+1,'該当★帯の踏破で入手。魔石制作に使用（売却不可）','magic_core')));
export const MAGIC_UNIQUE_MATERIALS=Object.freeze(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>material(row.id,row.name,row.tier==='mid'?2:3,'敵固有の魔石制作素材（売却不可）','magic_unique')));
const uniqueByEnemy=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>[row.enemyId,row]));
export const magicUniqueSource=(enemyId,star)=>{const row=uniqueByEnemy.get(enemyId);return row&&star>=row.minStar&&star<=row.maxStar?row:null;};
export function rollMagicUniqueMaterials(star,enemies,rng){
 const result={},seen=new Set();
 for(const enemy of enemies){
  if(seen.has(enemy.id))continue;seen.add(enemy.id);
  const row=magicUniqueSource(enemy.id,star);
  if(row&&rng()<row.chance)result[row.id]=1;
 }
 return result;
}
export async function installMagicStoneEconomy(data){
 const { MAGIC_STONE_RECIPES }=await import('./magic-stone-recipe-data.js');
 const { createMagicStoneRecipeCatalog }=await import('./magic-stone-transactions.js');
 data.materials=new Map([...data.materials].filter(([id])=>!isRetiredFixedMaterial(id)));
 for(const row of [...MAGIC_IMPRINT_MATERIALS,...MAGIC_CORE_MATERIALS,...MAGIC_UNIQUE_MATERIALS])data.materials.set(row.id,row);
 const recipes=createMagicStoneRecipeCatalog(MAGIC_STONE_RECIPES);
 for(const row of MAGIC_STONE_RECIPES)for(const option of row.options)for(const m of option)if(!data.materials.has(m.id))throw Error('魔石制作素材が未登録：'+m.id);
 data.magicStoneRecipesV1=recipes;
 return data;
}
export const isRetiredFixedMaterial=id=>/^(equipment_stone_|imprint_stone_|enhancement_stone_star_)/.test(id);
