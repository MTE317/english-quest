import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {rollBattleLoot} from '../js/loot.js';
import {dropRefreshPool,dropRefreshNamed} from '../js/drop-refresh.js';
import {gearDef,weaponPower,spellPower,equipmentArmorStats,canEquip,maxHp,equipFromStorage} from '../js/character.js';
import {weaponHands} from '../js/dual-wield.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {GameSession} from '../js/save.js';
import {startRun} from '../js/dungeon.js';
import {installIntroEquipmentTrial} from '../js/intro-equipment-trial.js';
import {MemoryStorage,seededRng,readJson} from './helpers.js';
const data=await loadLiveData({publishEquipment:false});
const legacy=createNewGame(data,defaultPartySpecs(data));
assert.equal(data.introEquipmentTrial,undefined);
installIntroEquipmentTrial(data,{...readJson('intro_equipment_trial.json'),enabled:true});
const preview=createNewGame(data,defaultPartySpecs(data));
const plain=[{monsterId:'slime'}];
function roll(game,id,seed,foes=plain,snapshot=game){
  return rollBattleLoot(data,game,id,1,foes,seededRng(seed),{ruleSnapshot:snapshot});
}
function sample(id,foes=plain){
  const out=new Map();
  const game=structuredClone(preview);
  for(let i=1;i<=1200;i++)for(const g of roll(game,id,Math.imul(i,0x9e3779b9),foes).gear)if(!out.has(g.id))out.set(g.id,g);
  return out;
}
test('release config stays off; only fresh opt-in save starts with #506 weight; old save stays unchanged',()=>{
  assert.equal(legacy.introEquipmentTrial,undefined);
  assert.equal(legacy.equipmentWeightGeneration,undefined);
  assert.equal(normalizeGame(data,structuredClone(legacy)).introEquipmentTrial,undefined);
  assert.equal(preview.introEquipmentTrial,1);
  assert(preview.party.every(m=>equipmentWeight(data,m).ok));
  const equipment = (g, tagged) => g.party.map(m => Object.fromEntries(Object.entries(m.equip).map(([slot, gear]) => {
    if (!gear) return [slot,null];
    const {introEquipmentTrial,dropRarityGeneration,affixPositions,...item}=gear;
    assert.equal(introEquipmentTrial,tagged?1:undefined);
    assert.equal(dropRarityGeneration,tagged?1:undefined);
    assert.deepEqual(affixPositions,tagged?{}:undefined);
    return [slot,item];
  })));
  assert.deepEqual(equipment(legacy,false),equipment(preview,true));
  const s=new GameSession({storage:new MemoryStorage()});s.startNew(preview);
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:21});
  assert.equal(s.run.introEquipmentTrial,1);
  assert.equal(s.run.equipmentWeightGeneration,1);
  assert.throws(()=>normalizeGame({...data,introEquipmentTrial:{...data.introEquipmentTrial,enabled:false}},structuredClone(preview)),/試遊設定/);
});
test('all ★1 routes use the same enabled equipment cohort; disabled profiles remain disabled',()=>{
  const pool=dropRefreshPool(data,1).flatMap(r=>r.defs).filter(d=>['weapon','shield','head','body','arm'].includes(d.slot));
  const actual=sample('map1_grassland');
  assert.equal(pool.length,76);assert(pool.every(d=>data.introEquipmentTrial.rows.has(d.id)));
  for(const d of pool.filter(d=>d.slot==='weapon'))assert.equal(data.introEquipmentTrial.rows.get(d.id).hands,weaponHands(data,d,1),d.id);
  assert(actual.size>=83);
  for(const [id,g] of actual){
    const row=data.introEquipmentTrial.rows.get(id);
    assert.equal(g.introEquipmentTrial,row?1:undefined,id);
    if(row)assert(Object.keys(row.fixed).every(key=>!Object.hasOwn(g.affixes,key)),id);
  }
  const boss={monsterId:'map1_well_keeper',boss:true};
  assert(dropRefreshNamed(data,boss.monsterId,1).some(row=>row.def.id==='u_well_maul'));
  assert.equal(sample('map1_well',[boss]).get('u_well_maul').introEquipmentTrial,1);
  const bounty={monsterId:'map1_bounty_almiraj',bounty:true};
  assert.equal(sample('map1_grassland',[bounty]).get('u_bounty_almiraj_new').introEquipmentTrial,1);
  assert([...sample('map1_woods').values()].every(g=>g.introEquipmentTrial===1 || !data.introEquipmentTrial.rows.has(g.id)));
  assert(!roll(legacy,'map1_grassland',15).gear.some(g=>g.introEquipmentTrial));
});
test('authored common +0, heavier shield and preserved drop UID feed native battle stats and equipment checks',()=>{
  const actual=sample('map1_grassland'),w=preview.party[0];
  const baseline=makeCommon(actual.get('sword_t2'));
  assert.equal(weaponPower(data,w,baseline),30);
  assert.equal(spellPower(data,w,makeCommon(actual.get('staff_t2'))),13);
  const shield=makeCommon(actual.get('great_shield_t1'));
  assert.deepEqual(equipmentArmorStats(data,w,shield),{def:9,res:2,hp:5,mp:0});
  const game=structuredClone(preview),m=game.party[0];
  game.storage.gear.push(shield);
  assert(canEquip(data,m,'offhand',shield).ok);
  const priorHP=maxHp(data,m);
  equipFromStorage(data,game,m,'offhand',shield.uid);
  assert.equal(maxHp(data,m),priorHP+5);
  const storage=new MemoryStorage();const s=new GameSession({storage});s.startNew(game);
  const loaded=new GameSession({storage}).game;
  assert.equal(loaded.party[0].equip.offhand.uid,shield.uid);
  assert.equal(gearDef(data,loaded.party[0].equip.offhand).introEquipmentDefinition.weight,5);

  const healer=game.party.find(m=>m.job==='white_mage');
  const heavy=makeCommon(actual.get('heavy_body_t2')),light=makeCommon(actual.get('cr_mirage')),beast=makeCommon(actual.get('cr_beastwall'));
  game.storage.gear.push(heavy,light,beast);
  equipFromStorage(data,game,healer,'body',heavy.uid);
  assert.deepEqual({total:equipmentWeight(data,healer).total,cap:equipmentWeight(data,healer).cap},{total:10,cap:15});
  assert.equal(canEquip(data,healer,'offhand',beast).weight.excess,1);
  assert.throws(()=>equipFromStorage(data,game,healer,'offhand',beast.uid),/重量/);
  assert(game.storage.gear.some(g=>g.uid===beast.uid));
  equipFromStorage(data,game,healer,'offhand',light.uid);
  assert.equal(equipmentWeight(data,healer).total,11);

});
function makeCommon(gear){
  assert(gear);
  return {...gear,enh:0,rarity:'common',dropRarityFill:0,affixes:{},affixOrigins:{}};
}
