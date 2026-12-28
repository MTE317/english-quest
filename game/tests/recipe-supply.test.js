import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { effectiveAlchemyRecipe, installIndividualEquipment } from '../js/individual-equipment.js';
import { materialsForEnemy } from '../js/loot.js';
import { makeEncounter } from '../js/encounter.js';
import { snapshotRewardProfile } from '../js/monster-rewards.js';
import { convertMaterials, essenceConversionTarget } from '../js/essences.js';
import { parseMaterialNeed, matchesNeed } from '../verification/legacy-town/material-needs.js';
import { canBrew, brew, canCraft, craft, craftAccess } from '../verification/legacy-adventure-v3/workshop.js';
import { readJson } from './helpers.js';

const old=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
const data=structuredClone(old);
data.equipmentRules.activeAffixGeneration=2;
const plan=data.equipmentRules.recipeMaterialGeneration2;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const rawSources=new Map();
for(const node of data.worldRoutes.nodes)for(const place of node.habitat){
  if(place.season!=='all')continue;
  const monster=data.monsters.get(place.id), rewardProfile=snapshotRewardProfile(data,place.id);
  const enemy={monsterId:place.id,boss:monster.isBoss||['boss','midboss'].includes(rewardProfile?.role),
    bounty:rewardProfile?.role==='bounty',rewardProfile};
  // Use repeatable recipes with regular enemies and fixed bosses, not bounty
  // lottery outcomes or an inaccessible future dungeon.
  if(enemy.bounty)continue;
  const pick=()=>materialsForEnemy(data,node.id,enemy,()=>0);
  for(const {id,count} of pick()){
    if(!rawSources.has(id))rawSources.set(id,{id,count,node,pick});
  }
}
function earn(game,id,count){
  const source=rawSources.get(id);
  assert.ok(source,id);
  const stock=game.storage.materials;
  let n=0;
  while(n<count){
    const x=source.pick().find(entry=>entry.id===id);
    assert.ok(x?.count>0,id);
    n+=x.count;
  }
  stock[id]=(stock[id]??0)+n;
}
function provision(game,recipe){
  const needs=parseMaterialNeed(data,recipe.materials);
  const chosen=needs.map(need=>{
    let id=need.id??[...rawSources.keys()].find(key=>matchesNeed(data,key,need));
    const mat=data.materials.get(id);
    assert.ok(mat,id);
    if(mat.kind==='essence'){
      const raw=[...rawSources.values()].find(x=>essenceConversionTarget(data,x.id)===id);
      assert.ok(raw,id);
      if(mat.essenceStage===3)assert.equal(raw.node.id,'map5_sector_zero');
      earn(game,raw.id,data.essences.conversionCount*need.count);
      convertMaterials(data,game,{essenceId:id,count:need.count});
    }else earn(game,id,need.count);
    return [id,need.count];
  });
  assert.equal(new Set(chosen.map(([id])=>id)).size,chosen.length);
  const after={...game.storage.materials};
  for(const [id,n] of chosen){
    after[id]-=n; if(!after[id])delete after[id];
  }
  return after;
}

test('15 repaired equipment recipes: mapped inputs, existing price, and crafting at workshop Lv1',()=>{
  assert.equal(Object.keys(plan.craft).length,15);
  for(const [id,row] of Object.entries(plan.craft)){
    const def=data.equipment.get(id), game=fresh(), oldDef=old.equipment.get(id);
    const oldRecipe=craftAccess(old,oldDef).recipe;
    assert.equal(oldRecipe.materials,row.from,id);
    assert.equal(game.facilities.workshop,1);
    game.gold=100000;
    const effective=craftAccess(data,def).recipe;
    assert.equal(effective.materials,row.to,id);
    assert.equal(effective.gold,oldRecipe.gold,id);
    assert.equal(canCraft(data,game,def),false,id);
    const after=provision(game,effective);
    assert.equal(canCraft(data,game,def),true,id);
    const uid=game.nextUid;
    craft(data,game,def,()=>0.4);
    assert.equal(game.gold,100000-Number(effective.gold),id);
    assert.deepEqual(game.storage.materials,after,id);
    const item=game.storage.gear.find(it=>it.uid===uid);
    assert.equal(item?.id,id);assert.equal(item.effectSchema,2);
  }
});

test('6 repaired high buff recipes: reached in MAP5 with no rare/boss input, using identical preview and payment',()=>{
  assert.equal(Object.keys(plan.alchemy).length,6);
  for(const [id,row] of Object.entries(plan.alchemy)){
    const original=data.alchemyRecipes.find(r=>r.id===id);
    assert.equal(effectiveAlchemyRecipe(old,original).materials,row.from);
    const recipe=effectiveAlchemyRecipe(data,original);
    assert.deepEqual(recipe,{...original,materials:row.to});
    const game=fresh(); game.facilities.alchemy=7;game.gold=100000;
    provision(game,recipe);
    assert.ok(canBrew(data,game,original),id);
    assert.equal(canBrew(old,game,original),false,id);
    const unchanged=structuredClone(game);
    assert.throws(()=>brew(old,game,original),/素材/);
    assert.deepEqual(game,unchanged);
    brew(data,game,original);
    assert.equal(game.items[recipe.result],2);
    assert.equal(game.gold,100000-Number(original.gold));
    for(const need of parseMaterialNeed(data,recipe.materials)){
      const matching=id=>matchesNeed(data,id,need);
      const used=Object.entries(unchanged.storage.materials).filter(([id])=>matching(id))
        .reduce((total,[id,n])=>total+n-(game.storage.materials[id]??0),0);
      assert.equal(used,need.count,id);
    }
    assert.equal(canBrew(data,game,original),false,id);
  }
});

test('used boss materials repeat in fixed battles and still grant two per victory',()=>{
  const ids=new Set(Object.values(plan.craft).map(row=>row.to.split(':')[0]).filter(id=>data.materials.get(id)?.kind==='boss'));
  assert.ok(ids.size>=5);
  for(const id of ids){
    const mat=data.materials.get(id), {node}=rawSources.get(id);
    const floor=Object.entries(node.fixedBattles??{}).find(([,r])=>r.boss===mat.sourceMonster)?.[0]
      ?? (node.bossId===mat.sourceMonster?node.battles:null);
    assert.ok(floor,id);
    for(const season of ['spring','winter']){
      const boss=makeEncounter(data,node.id,Number(floor),()=>.9,{boss:true,season}).find(e=>e.monsterId===mat.sourceMonster);
      assert.equal(boss?.boss,true,id);
      assert.equal(materialsForEnemy(data,node.id,boss,()=>.99).find(x=>x.id===id)?.count,2,id);
    }
  }
});

test('recipe overlay rejects altered source clauses, unknown materials, and quantity changes',()=>{
  const packed=readJson('individual_equipment_v2.json');
  for(const input of [
    {from:'other', to:'map5_tower_arkon_core:1|essence_soul_3:1'},
    {from:plan.craft.craft_heavy_head_s7.from,to:'absent_material:1|essence_soul_3:1'},
    {from:plan.craft.craft_heavy_head_s7.from,to:'map5_tower_arkon_core:2|essence_soul_3:1'},
  ]){
    const edited=structuredClone(old);
    edited.equipmentRules.recipeMaterialGeneration2.craft.craft_heavy_head_s7=input;
    assert.throws(()=>installIndividualEquipment(edited,packed,{fullWorld:true}),/craft_heavy_head_s7/);
  }
});
