import { affixV4Active } from './affix-design-v4.js';
import { starLuckCrystalId } from './adventure-effects-v4.js';
const BANDS=Object.freeze([[1,2],[3,4],[5,8],[9,12]]);
export const STAR_LUCK_DISMANTLE_CHANCE=Object.freeze({epic:.05,legendary:.08,artifact:.12,origin:.15});
export const STAR_LUCK_MATERIALS=Object.freeze(BANDS.map(([minStar,maxStar],i)=>Object.freeze({
  id:'star_luck_crystal_'+(i+1),name:'星運の魔晶石（'+['初級','中級','上級','特級'][i]+'）',
  kind:'rarity_crystal',rank:minStar,minStar,maxStar,
})));
export function installAdventureRewardsV4(data){
  if(affixV4Active(data)){
    for(const row of STAR_LUCK_MATERIALS)data.materials.set(row.id,{...row});
    // Keep the old material IDs internally for validation of retired data,
    // but do not expose any old alchemy product or recipe to the live game.
    for(const [id,item] of data.items)if(item.alchemyV2||item.dropIncense||item.effect==='bounty_lure')data.items.delete(id);
    data.alchemyRecipes=[];
    data.materialAlchemyRecipes={};
  }
  return data;
}
export const starLuckRewardV4=(star,count)=>({[starLuckCrystalId(star)]:count});
