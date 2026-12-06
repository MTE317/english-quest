import { loadData } from '../../../sim/balance.mjs';
import { monsterLootSummary } from '../../js/monster-rewards.js';
import { essenceConversionTarget } from '../../js/essences.js';
import { individualDefinition } from '../../js/individual-equipment.js';
import { matchesNeed, parseMaterialNeed } from '../../js/town.js';

const data=loadData({worldLayout:'map5'});
data.equipmentRules.activeAffixGeneration=2;
const placements=new Map();
const sourced=new Map();
function mark(id,node,season,monster,via=null) {
  if(!sourced.has(id))sourced.set(id,[]);
  sourced.get(id).push({dungeon:node.id,season,monster,via});
}
for(const node of data.worldRoutes.nodes){
  for(const x of node.habitat??[]){
    const monster=data.monsters.get(x.id);
    if(!monster)continue;
    placements.set(monster.id,true);
    for(const drop of monsterLootSummary(data,monster).materials){
      mark(drop.id,node,x.season??'all',monster.id);
      const essence=essenceConversionTarget(data,drop.id);
      if(essence)mark(essence,node,x.season??'all',monster.id,drop.id);
    }
  }
}
const design=[...data.individualEquipment.recipes.values()].filter(row=>row.status==='public');
const existing=data.recipes.filter(row=>!data.individualEquipment.recipes.has(row.id)&&
  Number(row.workshop_rank)<=7&&individualDefinition(data,row.id)?.star<=7);
const alchemy=data.alchemyRecipes.filter(row=>Number(row.workshop_rank)<=7);
function coverage(recipes){
  const missing=[];
  for(const recipe of recipes) {
    const needs=parseMaterialNeed(data,recipe.materials);
    const unavailable=needs.filter(need=>![...sourced.keys()].some(id=>matchesNeed(data,id,need)));
    if(unavailable.length)missing.push({id:recipe.id,missing:unavailable.map(({id,text,count})=>({id:id??null,text,count}))});
  }
  return {total:recipes.length,missing};
}
console.log(JSON.stringify({
  scope:'MAP1–5 monster reward sources only; any season, no time/route/sustainability guarantee',
  monsters:placements.size,
  materials:sourced.size,
  authoredWeaponsAndShields:coverage(design),
  otherPublicCrafts:coverage(existing),
  publicAlchemy:coverage(alchemy),
},null,2));
