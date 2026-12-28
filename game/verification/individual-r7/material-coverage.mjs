import { loadData } from '../../../sim/balance.mjs';
import { snapshotRewardProfile } from '../../js/monster-rewards.js';
import { materialsForEnemy } from '../../js/loot.js';
import { essenceConversionTarget } from '../../js/essences.js';
import { effectiveAlchemyRecipe, individualDefinition, individualRecipe } from '../../js/individual-equipment.js';
import { matchesNeed, parseMaterialNeed } from '../legacy-town/material-needs.js';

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
    const rewardProfile=snapshotRewardProfile(data,monster.id);
    const enemy={monsterId:monster.id,boss:monster.isBoss||['boss','midboss'].includes(rewardProfile?.role),
      bounty:rewardProfile?.role==='bounty',rewardProfile};
    // A zero roll includes all reachable positive-chance rows; this checks
    // runtime availability, not encounter frequency, crafting time or cost.
    for(const drop of materialsForEnemy(data,node.id,enemy,()=>0)){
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
const resolvedCraft=existing.map(row=>{
  const resolved=individualRecipe(data,individualDefinition(data,row.id));
  if(!resolved)throw Error(`制作の本体にレシピなし：${row.id}`);
  return resolved;
});
const resolvedAlchemy=alchemy.map(row=>effectiveAlchemyRecipe(data,row));
const conditions=(type,rows)=>Object.keys(data.equipmentRules.recipeMaterialGeneration2[type]).map(id=>{
  const row=rows.find(r=>r.id===id);
  return {id, materials:parseMaterialNeed(data,row.materials).map(need=>({
    ...need, sources:[...sourced].filter(([mat])=>matchesNeed(data,mat,need)).flatMap(([mat,via])=>via.map(source=>({mat,...source}))),
  }))};
});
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
  scope:'MAP1–5 runtime monster loot at a zero random roll; any season, no time/route/sustainability guarantee',
  monsters:placements.size,
  materials:sourced.size,
  authoredWeaponsAndShields:coverage(design),
  otherPublicCrafts:coverage(resolvedCraft),
  publicAlchemy:coverage(resolvedAlchemy),
  beforeOverlay:{otherPublicCrafts:coverage(existing),publicAlchemy:coverage(alchemy)},
  updatedSources:{
    craft:conditions('craft',resolvedCraft),
    alchemy:conditions('alchemy',resolvedAlchemy),
  },
},null,2));
