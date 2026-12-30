import {makeEncounter} from '../js/encounter.js';
import {seededRng} from '../js/dungeon.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {quoteMagicStoneCraft} from '../js/magic-stone-transactions.js';
import {validateMagicStoneLoadout} from '../js/magic-stone-state.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {MAGIC_STONE_RECIPES} from '../js/magic-stone-recipe-data.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {magicSiteImprints,magicCoreId,rollMagicUniqueMaterials,isRetiredFixedMaterial} from '../js/magic-stone-economy.js';
import {rollBattleMaterialA,rollClearMaterialA} from '../js/material-economy-a.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {quoteTownMagicStoneCraft,executeTownMagicStoneCommand} from '../js/magic-stone-town.js';
import {stackSellPrice} from '../js/shop-selling.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const fresh=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
test('all 738 approved recipe items, 186 live unique sources, all source materials registered and non-saleable',()=>{
 assert.equal(MAGIC_STONE_RECIPES.length,738);assert.equal(MAGIC_STONE_UNIQUE_MATERIALS.length,186);
 assert.equal(data.magicStoneRecipesV1.complete,true);
 assert.equal([...data.materials.keys()].filter(isRetiredFixedMaterial).length,0);
 for(const item of magicStoneCatalog.listItems()){
  const row=data.magicStoneRecipesV1.get(item.itemId),rank=item.cost,bands=['low','mid','high'].slice(0,rank);
  assert.equal(row.gold,[1500,20000,100000][rank-1]);
  const uniqueMap=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(m=>[m.id,m]));
  const coreId='ms_core_'+item.rank,imprintId='ms_imprint_'+item.effectId,catalystId='ms_catalyst_'+item.group;
  const materialFor=(option,id)=>option.find(m=>m.id===id)?.qty??0;
  const primary=row.options[0],primaryUnique=primary.filter(m=>uniqueMap.has(m.id));
  assert.equal(primaryUnique.length,rank);
  assert.ok(primaryUnique.every(m=>uniqueMap.get(m.id).role!=='bounty'),item.itemId);
  for(const [optionIndex,opt] of row.options.entries()){
   assert.equal(materialFor(opt,coreId),[5,15,25][rank-1]);
   assert.equal(materialFor(opt,imprintId),rank);
   assert.equal(materialFor(opt,catalystId),item.group==='all'?0:rank);
   const unique=opt.filter(m=>uniqueMap.has(m.id));
   assert.equal(unique.length,rank);
   assert.deepEqual(unique.map(m=>uniqueMap.get(m.id).tier).sort(),[...bands].sort());
   assert.ok(unique.every(m=>m.qty===1));
   assert.equal(opt.length,rank+2+(item.group==='all'?0:1));
   const bounty=unique.filter(m=>uniqueMap.get(m.id).role==='bounty');
   assert.ok(bounty.length<=1&&(!bounty.length||rank>=2));
   if(optionIndex>0){
    if(!bounty.length){
     assert.equal(rank,3);
     const early=uniqueMap.get(unique[2].id);
     assert.equal(early.minStar,['race_beast','phys_slash','phys_blunt'].includes(item.effectId)?10:9);
     assert.deepEqual(unique.slice(0,2),primaryUnique.slice(0,2));
    }
    const primaryIds=new Set(primaryUnique.map(m=>m.id));
    assert.equal(unique.filter(m=>!primaryIds.has(m.id)).length,1, item.itemId);
   }
   for(const m of opt){assert.ok(data.materials.has(m.id));assert.throws(()=>stackSellPrice(data,'material',m.id),/売却できません/);}
  }
 }
 // #969's 20-row overlay is conditional on missing live encounters.
 for(const [site,id] of [['map4_scorching_ascent','eq3_flame_demon'],['map4_meltcrystal_cavern','eq3_coolant_slime']]){
   const node=data.worldRoutes.nodes.find(n=>n.id===site);let seen=false;
   for(let floor=1;floor<=node.battles;floor++)for(let seed=1;seed<=100;seed++)if(makeEncounter(data,site,floor,seededRng({rng:seed*100023})).some(e=>e.monsterId===id))seen=true;
   assert.ok(seen,id);
 }
});
test('all 123 sites grant fixed clear imprints and correct first/repeat core amounts',()=>{
 for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const ids=magicSiteImprints(node.id);assert.ok(ids.length>=5&&ids.length<=6,node.id);
  for(const first of [true,false]){
   const rewards=rollClearMaterialA(node.id,node.rank,first,()=>0,undefined,.25,{fixedEquipment:true});
   assert.equal(rewards[magicCoreId(node.rank)],first?1:[1,4,9][Math.floor((node.rank-1)/4)]);
   assert.equal(rewards[ids[0]],first?2:1);
   assert.ok(Object.keys(rewards).every(id=>data.materials.has(id)&&!isRetiredFixedMaterial(id)));
  }
 }
});
test('unique source roll one per ID, no star cutoff and exact probability',()=>{
 for(const r of MAGIC_STONE_UNIQUE_MATERIALS){
  assert.ok(data.monsters.has(r.enemyId),r.id);const enemy={id:r.enemyId,role:r.role,hp:0};
  assert.deepEqual(rollMagicUniqueMaterials(r.minStar,[enemy,enemy],()=>0),{[r.id]:1});
  assert.deepEqual(rollMagicUniqueMaterials(1,[enemy],()=>0),{[r.id]:1});
  assert.deepEqual(rollMagicUniqueMaterials(12,[enemy],()=>0),{[r.id]:1});
  assert.deepEqual(rollMagicUniqueMaterials(r.minStar,[enemy],()=>r.chance),{});
  const site=r.sites[0];const s=data.worldRoutes.nodes.find(n=>n.id===site);assert.ok(s,site);
  assert.ok(rollBattleMaterialA(site,s.rank,[enemy],()=>0,{fixedEquipment:true})[r.id]===1,r.id);
 }
});
test('real town recipe quote, payment, rollback and reload idempotency',()=>{
 const itemId='gem_blade_elem_fire_low',g=fresh(),row=data.magicStoneRecipesV1.get(itemId);
 g.gold=5000;for(const m of row.options[0])g.storage.materials[m.id]=m.qty;
 const mem=new MemoryStorage(),session=new GameSession({storage:mem});assert.ok(session.startNew(g));
 const request={type:'craft',itemId,recipeIndex:0,qty:1,expectedRevision:0,requestId:'test:real-recipe'};
 const quote=quoteTownMagicStoneCraft(session,data,request),cmd={...request,quoteToken:quote.quoteToken};
 assert.equal(quote.affordable,true);assert.equal(quote.gold,1500);
 assert.deepEqual(quote.payments.map(({id,qty})=>({id,qty})),row.options[0]);
 const before=structuredClone(session.state),write=session.store.write;session.store.write=()=>false;
 assert.throws(()=>executeTownMagicStoneCommand(session,data,cmd),/保存/);assert.deepEqual(session.state,before);session.store.write=write;
 assert.deepEqual(executeTownMagicStoneCommand(session,data,cmd).uids,['ms:1']);
 const next=new GameSession({storage:mem});assert.deepEqual(executeTownMagicStoneCommand(next,data,cmd).uids,['ms:1']);assert.equal(next.game.gold,3500);assert.deepEqual(next.game.storage.materials,{});
});
test('two actual fixed expeditions apply correct clear core/imprints and retain earned materials',async()=>{
 const {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty}=await import('../js/dungeon.js');
 const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');const g=fresh(),mem=new MemoryStorage(),s=new GameSession({storage:mem});assert.ok(s.startNew(g));
 let expectedCores=0;
 for(let n=0;n<2;n++){
  startRun(data,s,{dungeonId:node.id,seed:112+n});
  let final=null;
  for(let step=0;s.run&&step<40;step++){
   flushPendingLoot(data,s);
   if(s.run.state==='cleared'){returnToTown(data,s);break;}
   if(s.run.state==='bounty_choice'){chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);continue;}
   if(!s.run.battle)startNextBattle(data,s);
   if(!s.run.battle)continue;
   s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';const r=afterBattle(data,s);if(r.loot.clearMaterials)final=r.loot.clearMaterials;
  }
  assert.equal(s.run,null);
  const cores=final.find(m=>m.id==='ms_core_low')?.count??0;
  if(n===0)assert.equal(cores,1);else assert.ok([0,1].includes(cores));
  expectedCores+=cores;
  assert.equal(s.game.storage.materials.ms_core_low,expectedCores);
  const imprints=final.filter(m=>m.id.startsWith('ms_imprint_'));
  assert.equal(imprints.reduce((n,m)=>n+m.count,0),n===0?2:1);
  assert.ok(imprints.every(m=>magicSiteImprints(node.id).includes(m.id)));
  assert.ok(Object.keys(s.game.storage.materials).every(id=>data.materials.has(id)&&!isRetiredFixedMaterial(id)));
  assert.equal(new GameSession({storage:mem}).game.storage.materials.ms_core_low,expectedCores);
 }
 assert.deepEqual(new GameSession({storage:mem}).game.storage.materials,s.game.storage.materials);
});

test('all 19 status families and 285 items can be crafted without progress or species unlock; equip uses personal level and weapon group',()=>{
 const additions=[
  ['毒','火傷','出血','束縛','暗闇','挑発'],
  ['睡眠','スタン','沈黙','魔力漏出'],
  ['猛毒','凍結','麻痺','封印'],
  ['恐怖','呪い','混乱'],
  ['魅了','死の宣告']
 ];
 const g=fresh(),knownRaces=new Set();
 const items=magicStoneCatalog.listItems().filter(i=>i.exclusive==='proc');
 assert.equal(items.length,285);
 assert.deepEqual(new Set(items.map(i=>magicStoneCatalog.effect(i.effectId).name)),new Set(additions.flat()));
 assert.equal(magicStoneCatalog.unlockedItems().length,738);
 for(let star=1;star<=12;star++){
  for(const i of items){
   const quote=quoteMagicStoneCraft(g,{star,knownRaces,recipes:data.magicStoneRecipesV1},{itemId:i.itemId,qty:1,recipeIndex:0});
   assert.equal(quote.gold,[1500,20000,100000][i.cost-1],i.itemId);
   assert.equal(quote.affordable,false); // no artificial grants or unlock tests
  }
 }
 for(const i of items){
  const loadout=[{uid:'ms:1',itemId:i.itemId,slotIndex:0}];
  for(const level of [1,19,20,39,40,79,80,119,120]){
   const capacity=level<20?1:level<40?2:level<80?3:level<120?4:5;
   const equip=()=>validateMagicStoneLoadout(loadout,{level,group:i.group});
   if(i.cost<=capacity)assert.equal(equip().used,i.cost,i.itemId);
   else assert.throws(equip,/容量/);
  }
  assert.throws(()=>validateMagicStoneLoadout(loadout,{level:120,group:null}),/グループ/);
 }
});
