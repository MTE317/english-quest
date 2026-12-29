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
import {magicImprintId,magicCoreId,rollMagicUniqueMaterials,isRetiredFixedMaterial} from '../js/magic-stone-economy.js';
import {rollBattleMaterialA,rollClearMaterialA,materialASite} from '../js/material-economy-a.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {quoteTownMagicStoneCraft,executeTownMagicStoneCommand} from '../js/magic-stone-town.js';
import {stackSellPrice} from '../js/shop-selling.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const fresh=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
test('all 735 approved recipe items, V3 source rows, all source materials registered and non-saleable',()=>{
 assert.equal(MAGIC_STONE_RECIPES.length,735);assert.equal(MAGIC_STONE_UNIQUE_MATERIALS.length,74);
 assert.equal(data.magicStoneRecipesV1.complete,true);
 assert.equal([...data.materials.keys()].filter(isRetiredFixedMaterial).length,0);
 for(const item of magicStoneCatalog.listItems()){
  const row=data.magicStoneRecipesV1.get(item.itemId);assert.equal(row.gold,[500,15000,100000][item.cost-1]);
  for(const opt of row.options)for(const m of opt){assert.ok(data.materials.has(m.id));assert.throws(()=>stackSellPrice(data,'material',m.id),/売却できません/);}
 }
 assert.ok(data.magicStoneRecipesV1.get('gem_blade_race_demon_mid').options[0].some(m=>m.id==='ms_unique_mid_eq3_flame_demon'));
 // #969's 20-row overlay is conditional on missing live encounters.
 for(const [site,id] of [['map4_scorching_ascent','eq3_flame_demon'],['map4_meltcrystal_cavern','eq3_coolant_slime']]){
   const node=data.worldRoutes.nodes.find(n=>n.id===site);let seen=false;
   for(let floor=1;floor<=node.battles;floor++)for(let seed=1;seed<=100;seed++)if(makeEncounter(data,site,floor,seededRng({rng:seed*100023})).some(e=>e.monsterId===id))seen=true;
   assert.ok(seen,id);
 }
});
test('all 123 real sites clear provides correct core and ungraded first imprint, not retired material',()=>{
 for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const p=materialASite(node.id);assert.ok(p,node.id);const family=p.imprint[0][0];
  for(const first of [true,false]){
   const rewards=rollClearMaterialA(node.id,node.rank,first,()=>0,{family},.25,{fixedEquipment:true});
   assert.equal(rewards[magicCoreId(node.rank)],1);assert.equal(rewards[magicImprintId(family)],first?2:1);
   assert.ok(Object.keys(rewards).every(id=>data.materials.has(id)&&!isRetiredFixedMaterial(id)));
  }
 }
});
test('unique source roll one per enemy/material, exact tier and probability, no role override',()=>{
 for(const r of MAGIC_STONE_UNIQUE_MATERIALS){
  assert.ok(data.monsters.has(r.enemyId),r.id);const enemy={id:r.enemyId,role:'boss'};
  assert.deepEqual(rollMagicUniqueMaterials(r.minStar,[enemy,enemy],()=>0),{[r.id]:1});
  assert.deepEqual(rollMagicUniqueMaterials(r.minStar-1,[enemy],()=>0),{});
  assert.deepEqual(rollMagicUniqueMaterials(r.maxStar+1,[enemy],()=>0),{});
  if(r.chance<1)assert.deepEqual(rollMagicUniqueMaterials(r.minStar,[enemy],()=>r.chance),{});
  const site=r.sites[0];const s=data.worldRoutes.nodes.find(n=>n.id===site);assert.ok(s,site);
  assert.ok(rollBattleMaterialA(site,s.rank,[{id:r.enemyId,role:r.role}],()=>0,{fixedEquipment:true})[r.id]===1,r.id);
 }
});
test('real town recipe quote, payment, rollback and reload idempotency',()=>{
 const itemId='gem_blade_elem_fire_low',g=fresh(),row=data.magicStoneRecipesV1.get(itemId);
 g.gold=5000;for(const m of row.options[0])g.storage.materials[m.id]=m.qty;
 const mem=new MemoryStorage(),session=new GameSession({storage:mem});assert.ok(session.startNew(g));
 const cmd={type:'craft',itemId,recipeIndex:0,qty:1,expectedRevision:0,requestId:'test:real-recipe'};
 assert.equal(quoteTownMagicStoneCraft(session,data,cmd).affordable,true);
 const before=structuredClone(session.state),write=session.store.write;session.store.write=()=>false;
 assert.throws(()=>executeTownMagicStoneCommand(session,data,cmd),/保存/);assert.deepEqual(session.state,before);session.store.write=write;
 assert.deepEqual(executeTownMagicStoneCommand(session,data,cmd).uids,['ms:1']);
 const next=new GameSession({storage:mem});assert.deepEqual(executeTownMagicStoneCommand(next,data,cmd).uids,['ms:1']);assert.equal(next.game.gold,4500);assert.deepEqual(next.game.storage.materials,{});
});
test('two actual fixed expeditions award exactly one core per clear and retain dismantled catalysts',async()=>{
 const {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty}=await import('../js/dungeon.js');
 const {dismantle}=await import('../js/workshop.js');
 const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');const g=fresh(),mem=new MemoryStorage(),s=new GameSession({storage:mem});assert.ok(s.startNew(g));
 const family=materialASite(node.id).imprint[0][0];
 for(let n=0;n<2;n++){
  startRun(data,s,{dungeonId:node.id,seed:112+n,firstStoneChoice:n===0?{family}:undefined});
  let final=null;
  for(let step=0;s.run&&step<40;step++){
   flushPendingLoot(data,s);
   if(s.run.state==='cleared'){returnToTown(data,s);break;}
   if(s.run.state==='bounty_choice'){chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);continue;}
   if(!s.run.battle)startNextBattle(data,s);
   if(!s.run.battle)continue;
   s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';const r=afterBattle(data,s);if(r.loot.clearMaterials)final=r.loot.clearMaterials;
  }
  assert.equal(s.run,null);assert.equal(s.game.storage.materials.ms_core_low,n+1);assert.equal(final.find(m=>m.id==='ms_core_low').count,1);
  assert.ok(Object.keys(s.game.storage.materials).every(id=>data.materials.has(id)&&!isRetiredFixedMaterial(id)));
  assert.equal(new GameSession({storage:mem}).game.storage.materials.ms_core_low,n+1);
 }
 for(const weapon of s.game.storage.gear.filter(g=>data.fixedEquipmentCatalog.get(g.id).category==='weapon'))dismantle(data,s.game,weapon,()=>0);
 assert.ok(Object.keys(s.game.storage.materials).some(id=>id.startsWith('ms_catalyst_')));
 // Grassland's plant imprint is deliberately not automatically unlocked: its
 // target species is encountered on later sites. The separate transaction
 // test proves craft when an eligible recipe and resources are available.
});

test('catalog, real recipe quotes and equip agree on 19 families across ★1–12 and all weapons',()=>{
 const additions=[
  ['毒','火傷','出血','束縛','暗闇','挑発'],
  ['睡眠','スタン','沈黙','魔力漏出'],
  ['猛毒','凍結','麻痺','封印'],
  ['恐怖','呪い','混乱'],
  ['魅了','死の宣告']
 ];
 const g=fresh();
 const knownRaces=new Set();
 const items=magicStoneCatalog.listItems().filter(i=>i.exclusive==='proc');
 assert.equal(items.length,285);
 for(let star=1;star<=12;star++){
  const unlocked=new Set(additions.slice(0,star).flat());
  const listed=magicStoneCatalog.unlockedItems(star,knownRaces).filter(i=>i.exclusive==='proc');
  const visible=new Set(listed.map(i=>i.itemId));
  assert.deepEqual(new Set(listed.map(i=>magicStoneCatalog.effect(i.effectId).name)),unlocked);
  assert.equal(visible.size,unlocked.size*5*(star<5?1:star<9?2:3));
  for(const i of items){
   const allowed=unlocked.has(magicStoneCatalog.effect(i.effectId).name)&&star>=({low:1,mid:5,high:9})[i.rank];
   const quote=()=>quoteMagicStoneCraft(g,{star,knownRaces,recipes:data.magicStoneRecipesV1},{itemId:i.itemId,qty:1,recipeIndex:0});
   const equip=()=>validateMagicStoneLoadout([{uid:'ms:1',itemId:i.itemId,slotIndex:0}],{star,group:i.group});
   assert.equal(visible.has(i.itemId),allowed,i.itemId);
   if(allowed){
    assert.equal(quote().gold,[500,15000,100000][i.cost-1]);
    assert.equal(equip().used,i.cost);
   }else{
    assert.throws(quote,/解禁/);
    assert.throws(equip,/解禁/);
   }
  }
 }
});
