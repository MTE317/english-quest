import { stoneV3Active, STONE_MATERIALS } from './adventure-stones-v3.js';
import { affixV4Active } from './affix-design-v4.js';
import { starLuckCrystalId } from './adventure-effects-v4.js?v=enemy-redesign-runtime-1';
const BANDS=Object.freeze([[1,2],[3,4],[5,8],[9,12]]);
export const STAR_LUCK_DISMANTLE_CHANCE=Object.freeze({epic:.05,legendary:.08,artifact:.12,origin:.15});
export const STAR_LUCK_MATERIALS=Object.freeze(BANDS.map(([minStar,maxStar],i)=>Object.freeze({
  id:'star_luck_crystal_'+(i+1),name:'星運の魔晶石（'+['初級','中級','上級','特級'][i]+'）',
  kind:'rarity_crystal',rank:minStar,minStar,maxStar,
})));
export const RETIRED_ADVENTURE_MATERIALS_V4=Object.freeze(['enchant_powder','rarity_crystal_epic','rarity_crystal_legendary','rarity_crystal_artifact','rarity_crystal_origin','rarity_promotion_crystal','rarity_transfer_crystal']);
export function installAdventureRewardsV4(data){
  if(affixV4Active(data)){
    for(const row of (stoneV3Active(data)?STONE_MATERIALS:STAR_LUCK_MATERIALS))data.materials.set(row.id,{...row});
    if(stoneV3Active(data))for(const row of STAR_LUCK_MATERIALS)data.materials.delete(row.id);
    // Configured legacy crystal rates are still used as internal reward weights.
    for(const id of RETIRED_ADVENTURE_MATERIALS_V4)data.materials.delete(id);
    for(const [id,item] of data.items)if(item.alchemyV2||item.dropIncense||item.effect==='bounty_lure')data.items.delete(id);
    data.alchemyRecipes=[];
    data.materialAlchemyRecipes={};
  }
  return data;
}
export const starLuckRewardV4=(star,count)=>({[starLuckCrystalId(star)]:count});
