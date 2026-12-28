import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import {v3AdventureRaw,  MemoryStorage, readJson, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { dropRefreshPool, rollOrdinaryBattleGear, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { rollBattleLoot } from '../js/loot.js';
import { equipmentPerformance, gearDef, weaponPower } from '../js/character.js';
import { equipmentRate } from '../js/affix-combat-v2.js';
import { enchant, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { equipmentBaseRows, equipmentEffectRows } from '../js/equipment-picker-model.js';

const raw={...v3AdventureRaw(loadRaw()),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),
  recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
assert.equal(raw.balance.loot_refresh.publish,true); // Same gate as loadGameData.
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const version=1;
const createGame=()=>createNewGame(data,defaultPartySpecs(data));
const sequence=(...rolls)=>()=>rolls.shift()??.4;
const enemy={monsterId:'slime'};
const base=(item)=>equipmentPerformance(data,null,item,undefined,{includeAptitude:false}).base;
const normalized=(gear)=>Object.fromEntries(Object.entries(gear).filter(([key])=>key!=='uid'));
function fixture(id, star) {
  const leaf=dropRefreshPool(data,star,version).find(row=>row.defs.some(def=>def.id===id));
  assert.ok(leaf,id);
  const index=leaf.defs.findIndex(def=>def.id===id);
  return {select:(index+.5)/leaf.defs.length, weight:row=>Number(row===leaf)};
}
function roll(game,id,star,lineupGeneration,rank=0) {
  const {select,weight}=fixture(id,star);
  const items=rollDropRefreshGearSet(data,game,enemy,star,sequence(0,0,select,rank),weight,true,true,{lineupGeneration});
  assert.equal(items.length,1);
  assert.equal(items[0].id,id);
  return items[0];
}

test('★6・7の既存通常11品にだけ役割を付け、旧個体・現行マスター・等級・枠を変えない',()=>{
  const game=createGame();
  assert.equal(version,1);
  assert.equal(data.dropRefreshRoleIdentity.size,11);
  for (const [id,role] of data.dropRefreshRoleIdentity){
    const master=data.equipment.get(id);
    assert.ok(master);
    assert.ok([6,7].includes(master.star),id);
    const old=roll(game,id,master.star,0);
    const next=roll(game,id,master.star,version);
    const unknown=roll(game,id,master.star,99);
    assert.deepEqual(normalized(unknown),normalized(old),id);
    assert.equal(old.id,next.id);
    assert.notEqual(old.uid,next.uid);
    assert.equal(old.rarity,next.rarity);
    assert.equal(Object.keys(old.affixes).length,0);
    assert.equal(Object.keys(next.affixes).length,0);
    assert.equal(old.dropRarityFill,next.dropRarityFill);
    assert.equal(gearDef(data,old).name,gearDef(data,next).name);
    assert.ok(Object.keys(role.fixed).every(key=>gearDef(data,old).intrinsicEffects?.[key]===undefined),id);
    assert.deepEqual(next.craftFixedEffects,role.fixed,id);
    assert.deepEqual(gearDef(data,next).intrinsicEffects,role.fixed,id);
    assert.deepEqual(equipmentPerformance(data,null,next).fixed,role.fixed,id);
    const shown=Object.fromEntries(equipmentBaseRows(data,null,next).map(row=>[row.id,row.value]));
    assert.deepEqual(shown,base(next),id);
    const shownFixed=Object.fromEntries(equipmentEffectRows(data,null,next).map(row=>[row.key,row.value]));
    assert.deepEqual(shownFixed,role.fixed,id);
    assert.ok(Object.keys(base(next)).some(key=>base(next)[key]<base(old)[key]),id);
    assert.equal(next.dropBaseMultiplier,(master.dropBaseMultiplier??1)*role.baseMultiplier,id);
    assert.notEqual(next.craftFixedEffects,role.fixed,id);
    for (const key of Object.keys(role.fixed)) assert.notEqual(master.intrinsicEffects?.[key],role.fixed[key],id);
  }
});

test('通常戦2–4枠、強敵の別固有枠、非対象銘柄は不変。実際に出た個体だけ固定を読む',()=>{
  const game=createGame();
  const id='craft_spear_s6';
  const {select,weight}=fixture(id,6);
  for (const [countRoll,count] of [[0,2],[.4,3],[.8,4]]){
    const items=rollOrdinaryBattleGear(data,game,6,sequence(countRoll,...Array.from({length:count},()=>[0,select,0]).flat()),weight,{lineupGeneration:version});
    assert.equal(items.length,count);
    assert.deepEqual(items.map(gear=>[gear.id,gear.craftFixedEffects.NORMAL_DMG]),Array.from({length:count},()=>[id,9]));
  }
  const standard='spear_t12';
  assert.deepEqual(normalized(roll(game,standard,6,version)),normalized(roll(game,standard,6,0)));
  for(const lineage of [0,version]){
    const boss={monsterId:'map1_well_keeper',boss:true};
    const gear=rollDropRefreshGearSet(data,game,boss,1,()=>0,undefined,true,true,{lineupGeneration:lineage});
    assert.equal(gear.length,1);
    assert.equal(gear[0].rarity,'rare');
    assert.ok(gearDef(data,gear[0]).unique);
  }
});

test('新規遠征だけ新世代を保存し、同じ★6勝利でも旧遠征の獲得品を遡及変更しない',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  const game=createGame();
  session.startNew(game);
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:5});
  assert.equal(session.run.dropLineupGeneration,data.dropRefreshRoleIdentityVersion);
  session.updateRun(run=>{ run.dropLineupGeneration=version; });
  const restored=new GameSession({storage});
  restored.load(data);
  assert.equal(restored.run.dropLineupGeneration,version);
  const oldSnapshot={...restored.run};
  delete oldSnapshot.dropLineupGeneration;
  const site=data.worldRoutes.nodes.find(n=>n.rank===6).id;
  // Reward flow uses the real rules. Common rolls keep random-affix selection
  // from consuming different counts between branches.
  const tuningId='craft_spear_s6';
  const {select}=fixture(tuningId,6);
  const pool=dropRefreshPool(data,6,version);
  const leaf=pool.find(row=>row.defs.some(d=>d.id===tuningId));
  const total=pool.reduce((n,row)=>n+row.weight,0);
  const start=pool.slice(0,pool.indexOf(leaf)).reduce((n,row)=>n+row.weight,0);
  const bucket=(start+leaf.weight/2)/total;
  // Find one deterministic roll sequence through the actual gold/material
  // prepass, then verify identical gear IDs and fixed snapshot difference.
  const rowSequence=[0,bucket,select,0,bucket,select,0];
  let comparison;
  for (let prefix=0;prefix<40;prefix++) {
    const results=[oldSnapshot,restored.run].map(ruleSnapshot=>rollBattleLoot(data,game,site,1,[enemy],
      sequence(...Array(prefix).fill(0),...rowSequence),{ruleSnapshot}));
    if(results.every(result=>result.gear.length===2&&result.gear.every(gear=>gear.id===tuningId&&gear.rarity==='common'))){
      comparison=results;
      break;
    }
  }
  assert.ok(comparison,'fixture could not select a tuning candidate through actual loot');
  assert.ok(comparison[0].gear.every(gear=>gear.craftFixedEffects?.NORMAL_DMG===undefined));
  assert.ok(comparison[1].gear.every(gear=>gear.craftFixedEffects.NORMAL_DMG===9));
  assert.deepEqual(comparison[0].materials,comparison[1].materials);
  assert.equal(comparison[0].gold,comparison[1].gold);
});

test('装備UID・基礎係数・固定効果は所持保存と全再付与／数値再抽選を通して維持される',()=>{
  const game=createGame();
  game.gold=1000000;
  game.storage.materials.enchant_powder=999;
  const id='craft_staff_s6',old=roll(game,id,6,0), tuned=roll(game,id,6,version,.999);
  const before=base({...tuned,enh:5});
  const oldBefore=base({...old,enh:5});
  assert.equal(weaponPower(data,null,{...tuned,enh:5},undefined,{includeAptitude:false}),before.weapon);
  assert.equal(equipmentRate(data,{equip:{weapon:roll(game,id,6,version)}},'MP_SAVE'),.07);
  assert.equal(equipmentRate(data,{equip:{weapon:old}},'MP_SAVE'),0);
  game.storage.gear.push(old,tuned);
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(game);
  s.update(current=>{
    const gear=current.storage.gear.find(g=>g.uid===tuned.uid);
    const check=()=>{
      assert.equal(gear.rarity,'origin');
      assert.equal(Object.keys(gear.affixes).length,6);
      assert.ok(!Object.hasOwn(gear.affixes,'MP_SAVE'));
      assert.deepEqual(gear.craftFixedEffects,{MP_SAVE:7});
      assert.deepEqual(base({...gear,enh:5}),before);
    };
    check();
    enchant(data,current,gear,null,seededRng(8129));
    check();
    const effect=Object.keys(gear.affixes)[0];
    reroll(data,current,gear,effect,seededRng(98));
    check();
  });
  const reload=new GameSession({storage});
  reload.load(data);
  assert.deepEqual(reload.game.storage.gear.find(g=>g.uid===old.uid),old);
  assert.deepEqual(reload.game.storage.gear.find(g=>g.uid===tuned.uid),s.game.storage.gear.find(g=>g.uid===tuned.uid));
  assert.deepEqual(base({...reload.game.storage.gear.find(g=>g.uid===old.uid),enh:5}),oldBefore);
});

test('同じIDの別世代2個体を遠征の保存と全滅復元で混同しない',()=>{
  const game=createGame(), storage=new MemoryStorage(), original=new GameSession({storage});
  const id='craft_dagger_s6';
  const before=[roll(game,id,6,0),roll(game,id,6,version)];
  game.storage.gear.push(...before);
  original.startNew(game);
  startRun(data,original,{dungeonId:'map1_grassland',stoneId:'00',seed:41});
  let pending;
  original.updateRun((run,current)=>{
    pending=roll(current,id,6,version);
    run.backpack.gear.push(pending);
  });
  const restored=new GameSession({storage});
  restored.load(data);
  const ids=new Set(before.map(g=>g.uid));
  assert.deepEqual(restored.run.snapshot.storage.gear.filter(g=>ids.has(g.uid)),before);
  assert.deepEqual(restored.run.backpack.gear.find(g=>g.uid===pending.uid),pending);
  restored.wipe();
  assert.equal(restored.run,null);
  assert.deepEqual(restored.game.storage.gear.filter(g=>ids.has(g.uid)),before);
  assert.ok(!restored.game.storage.gear.some(g=>g.uid===pending.uid));
});
