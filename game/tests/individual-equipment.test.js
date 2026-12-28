import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { parseAmounts } from '../js/csv.js';
import { readJson, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { definitionForInstance, individualDefinition, individualRecipe, installIndividualEquipment } from '../js/individual-equipment.js';
import { gearDef, gearEffects, makeGear } from '../js/character.js';
import { gearDropPool, gearDropCount } from '../js/gear-drop-rules.js';
import { rollGearDrop, rollStrongEnemyGear } from '../js/loot.js';
import { canCraft, craft, craftAccess, enchant } from '../verification/legacy-adventure-v3/workshop.js';
import { weaponHandsForGeneration } from '../js/equipment-rulebook.js';
import { monsterLootSummary } from '../js/monster-rewards.js';
import { essenceConversionTarget } from '../js/essences.js';
import { GameSession } from '../js/save.js';
import { startRun } from '../js/dungeon.js';

const zero=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'}), packed=readJson('individual_equipment_v2.json');
const stage=()=>{
  const d=structuredClone(zero);
  d.equipmentRules.activeHandsGeneration=1;d.equipmentRules.activeAffixGeneration=2;
  installIndividualEquipment(d,packed,{fullWorld:true});return d;
};
const fresh=d=>createNewGame(d,defaultPartySpecs(d));
const plan=readJson('../docs/design/individual-equipment-20261206/results/equipment.json');

test('749 authored weapons and shields / 129 additions coexist with originals without changing a generation-zero fixture',()=>{
  const d=stage();
  assert.equal(packed.equipment.length,749);
  assert.equal(d.individualEquipment.definitions.size,910);
  assert.equal(d.individualEquipment.additions.size,129);
  assert.deepEqual([...d.individualEquipment.blocked],['u_beast_den_boss','u_bounty_07_2','u_bone_bridge_boss']);
  assert.equal(d.equipment.size-zero.equipment.size,129);
  for(const id of zero.equipment.keys())assert.ok(d.equipment.has(id),id);
  for(const spec of plan){
    const def=individualDefinition(d,spec.id);
    assert.equal(def.kind,spec.kind);
    assert.deepEqual(def.intrinsicEffects,spec.fixedEffects);
    if(def.slot==='weapon')assert.equal(weaponHandsForGeneration(d,def,1),spec.hands,spec.id);
    assert.equal(def.individualDrop,Boolean(spec.newDrop),spec.id);
    if(!zero.equipment.has(spec.id))assert.equal(gearDropPool(zero,spec.star).weapon.some(r=>r.id===spec.id),false);
  }
  assert.equal(zero.equipmentRules.activeAffixGeneration,0);
  assert.ok(craftAccess(zero,zero.equipment.get('sword_t1'),1));
});

test('new common pool uses #289 availability with generation-specific gear and starter allocations',()=>{
  const d=stage(), game=fresh(d);
  const ids=[];
  for(let star=1;star<=12;star++){
    const pool=gearDropPool(d,star,2);
    assert.equal(pool.weapon.length,22,`star=${star}`);
    assert.equal(pool.shield.length,3);
    assert.ok(pool.armor.length>0);assert.ok(pool.cloak.length>0);
    ids.push(...pool.weapon.map(r=>r.id),...pool.shield.map(r=>r.id));
  }
  assert.equal(new Set(ids).size,300);
  for(const m of game.party)assert.match(m.equip.weapon.id,/_t1$/);
  const legacyParty=fresh(zero).party;
  assert.deepEqual(game.party.map(m=>m.equip.weapon.id),legacyParty.map(m=>m.job==='knight'?'spear_t1':m.equip.weapon.id));
  assert.equal(rollGearDrop(d,game,'map1_grassland',1,rngFor(40)).effectSchema,2);
  assert.equal(rollGearDrop(d,game,'map1_grassland',1,rngFor(40),{affixGeneration:0}).effectSchema,undefined);
  assert.equal(gearDropCount({},()=>0),0);assert.equal(gearDropCount({boss:true},()=>.99),3);
  assert.equal(d.individualEquipment.profiles.size,45);
});

test('all 123 public authored recipes have sources; factory test consumes only materials and keeps UID provenance',()=>{
  const d=stage(), game=fresh(d), known=new Set();
  for(const id of new Set(d.worldRoutes.nodes.flatMap(node=>node.habitat.map(row=>row.id)))){
    const m=d.monsters.get(id);if(!m)continue;
    for(const {id:material} of monsterLootSummary(d,m).materials){
      known.add(material);
      const essence=essenceConversionTarget(d,material);
      if(essence)known.add(essence);
    }
  }
  const recipes=[...d.individualEquipment.recipes.values()].filter(r=>r.status==='public');
  assert.equal(recipes.length,123);
  for(const r of recipes)for(const mat of parseAmounts(r.materials))assert.ok(known.has(mat.id),r.id+' / '+mat.id);
  const r=recipes.find(r=>r.id==='cr1_sword');
  const def=d.equipment.get(r.itemId);
  const prior=makeGear(game,'sword_t1',{affixes:{STR:9},enh:5});game.storage.gear.push(prior);
  Object.assign(game.storage.materials,Object.fromEntries(parseAmounts(r.materials).map(({id,count})=>[id,count])));
  game.gold=999999;
  assert.equal(craftAccess(d,d.equipment.get('sword_t1'),11),null);
  assert.equal(individualRecipe(d,d.equipment.get('sword_t1')),null);
  assert.ok(canCraft(d,game,def));
  craft(d,game,def,()=>.1);
  const made=game.storage.gear.at(-1);
  assert.ok(made.uid!==prior.uid&&made.crafted);
  assert.equal(made.affixGeneration,2);assert.equal(made.effectSchema,2);assert.equal(made.affixContext.source,'craft');
  assert.equal(game.gold,999999-r.gold);assert.deepEqual(game.storage.gear[0],prior);
  for(const {id} of parseAmounts(r.materials))assert.equal(game.storage.materials[id],undefined);
});

test('new strong enemy table is one chance, chooses at most one, has explicit zero and preserves the old route fallback',()=>{
  const d=stage(), game=fresh(d), id='map1_bounty_almiraj';
  assert.equal(d.individualEquipment.drops.size,47);
  let calls=0;
  const empty=rollStrongEnemyGear(d,game,{monsterId:id,bounty:true},()=>{calls++;return .4;},2);
  assert.deepEqual(empty,[]);assert.equal(calls,1);
  const [gear]=rollStrongEnemyGear(d,game,{monsterId:id,bounty:true},()=>.05,2);
  assert.equal(gear.id,'u_bounty_almiraj_new');assert.equal(gearDef(d,gear).slot,'shield');assert.equal(gear.effectSchema,2);
  const none=[...d.individualEquipment.drops].find(([,entry])=>entry.total===0)[0];
  assert.deepEqual(rollStrongEnemyGear(d,game,{monsterId:none,boss:true},()=>assert.fail('random not consumed'),2),[]);
  const old=rollStrongEnemyGear(d,game,{monsterId:id,bounty:true},()=>.05,0);
  assert.ok(old.every(g=>g.effectSchema===undefined&&g.id!==gear.id));
});

test('old independent values, names and fixed element persist until reforge; reforge updates exactly one UID',()=>{
  const d=stage(), game=fresh(zero);
  const [id]=plan.filter(r=>r.recipeId&&r.status==='public'&&r.addedElement).map(r=>r.id);
  assert.ok(zero.equipment.has(id),id);
  const gear=makeGear(game,id,{rarity:'unique',enh:5,affixes:{STR:8},affixOrigins:{STR:'unique'}});
  game.storage.gear.push(gear);
  const old=structuredClone(gear);
  normalizeGame(d,game);
  assert.deepEqual(gear,old);
  assert.equal(definitionForInstance(d,gear),d.equipment.get(id));
  game.gold=999999;game.storage.materials.enchant_powder=50;
  enchant(d,game,gear,null,()=>.2);
  assert.equal(gear.uid,old.uid);
  assert.equal(gear.effectSchema,2);assert.equal(gear.enh,old.enh);
  const def=definitionForInstance(d,gear);
  assert.equal(def.addedElement,plan.find(r=>r.id===id).addedElement);
  assert.ok(!Object.hasOwn(gearEffects(gear,def,d,game.party[0]),`ELEMENT:${def.addedElement}`));
  assert.notEqual(def, d.equipment.get(id));
});

test('old expedition keeps its generation and same equipped ID instead of adopting new definition on reload',()=>{
  const d=stage(), old=fresh(zero), storage=new MemoryStorage(), s=new GameSession({storage});
  s.startNew(old);startRun(zero,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:119});
  const reload=new GameSession({storage});normalizeGame(d,reload.game,reload.run);
  assert.equal(reload.run.affixRulesGeneration,undefined);
  assert.equal(reload.game.party[0].equipmentRulesGeneration??0,0);
  assert.equal(reload.game.party[0].equip.weapon.uid,old.party[0].equip.weapon.uid);
  assert.equal(reload.run.snapshot.party[0].equip.weapon.id,old.party[0].equip.weapon.id);
});
