import { buildGameData } from '../../js/gamedata.js';
import { loadRaw, measureSupply } from '../monster-materials-v2/supply.mjs';
import { readJson } from '../../tests/helpers.js';
import { craftAccess, craftNeeds } from '../legacy-adventure-v3/workshop.js';
import { matchesNeed } from '../legacy-town/material-needs.js';
import { aptitudeMul } from '../../js/character.js';

const data=buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
const byRegion=measureSupply(data);
const rows=[];
for(let star=1;star<=7;star++){
  const candidates=byRegion.filter(row=>row.star<=star);
  const owned=[...new Set(candidates.flatMap(row=>Object.keys(row.supply).filter(id=>row.supply[id]>0)))];
  const enemies=new Set(candidates.flatMap(row=>Object.keys(row.foes).filter(id=>row.foes[id]>0)));
  // Star-based recipe gates need a real qualifying arrival, not merely a same-star material source.
  const reachableStar=Math.max(1,...candidates.map(row=>data.recipeUnlocks.sites.get(row.id)?.star??1));
  const groups={weapon:[],armor:[],cloak:[],accessory:[]};
  for(const [id,rule] of data.recipeUnlocks.requirements){
    const def=data.equipment.get(id);
    if(def.star!==star||aptitudeMul(data,'white_mage',def)==null)continue;
    const group=['head','body','arm'].includes(def.slot)?'armor':def.slot;
    if(!groups[group] || (group==='weapon' && def.kind!=='staff'))continue;
    if(rule.monster ? !enemies.has(rule.monster) : rule.star>reachableStar)continue;
    if(!craftNeeds(data,def,craftAccess(data,def).recipe).every(need=>owned.some(id=>matchesNeed(data,id,need))))continue;
    groups[group].push({id, name:def.name});
  }
  rows.push({star,reachableStar, candidates:Object.fromEntries(Object.entries(groups).map(([key,values])=>[key,{count:values.length,examples:values.slice(0,3)}]))});
}
console.log(JSON.stringify(rows,null,2));
