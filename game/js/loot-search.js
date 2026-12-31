import { MAGIC_STONE_IMPRINTS } from './magic-stone-imprint-data.js';
import { MAGIC_STONE_UNIQUE_MATERIALS } from './magic-stone-unique-data.js';
import { WEAPON_GROUPS } from './fixed-equipment-groups.js';

export const LOOT_SEARCH_KEY='loot_search';
export const LOOT_SEARCH_RATE=.9;
export const LOOT_SEARCH_MATERIAL_IDS=Object.freeze([
  ...MAGIC_STONE_IMPRINTS.map(row=>row.id),
  ...Object.keys(WEAPON_GROUPS).map(group=>'ms_catalyst_'+group),
  ...MAGIC_STONE_UNIQUE_MATERIALS.map(row=>row.id),
].sort());
export function lootSearchCost(star){
  if(!Number.isInteger(star)||star<1||star>12)throw Error('遠征先の★が不正です。');
  return 10*Math.ceil(star/4);
}
export const lootSearchAvailable=stock=>LOOT_SEARCH_MATERIAL_IDS.reduce((sum,id)=>sum+Math.max(0,(stock[id]??0)-4),0);

// Re-evaluate the largest remaining stack after each unit. Sorted IDs give
// deterministic tie-breaking and quoting never mutates the player's inventory.
export function planLootSearchPayment(stock,star){
  const cost=lootSearchCost(star),available=lootSearchAvailable(stock),materials={};
  if(available<cost)return {cost,available,materials};
  for(let i=0;i<cost;i++){
    let best=null,count=4;
    for(const id of LOOT_SEARCH_MATERIAL_IDS){
      const remaining=(stock[id]??0)-(materials[id]??0);
      if(remaining>count){best=id;count=remaining;}
    }
    materials[best]=(materials[best]??0)+1;
  }
  return {cost,available,materials};
}
