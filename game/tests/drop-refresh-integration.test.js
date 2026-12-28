import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGameData } from '../js/gamedata.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { afterBattle,chooseWorldBounty,returnToTown,startNextBattle,startRun } from '../js/dungeon.js';
import { dropRefreshNamed,dropRefreshPool,dropRefreshRole,rollDropRefreshGear } from '../js/drop-refresh.js';
import { rollBattleLoot } from '../js/loot.js';
import { NAMED_BALANCE } from '../js/named-drop-balance.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { canCraft,craft,enchant } from '../verification/legacy-adventure-v3/workshop.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import {v3AdventureRaw,  MemoryStorage,readJson,seededRng } from './helpers.js';

const raw={...v3AdventureRaw(loadRaw()),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);

test('公開45地点の中ボス・ボス・賞金首全59枠に地点★の固有品があり、実際に+0で得る',()=>{
  let count=0;
  for(const node of data.worldRoutes.nodes) for(const entry of node.habitat) {
    const monster=data.monsters.get(entry.id);
    const enemy={monsterId:entry.id,boss:monster.isBoss,bounty:monster.role==='bounty'};
    const role=dropRefreshRole(data,enemy);
    if (!['midboss','boss','bounty'].includes(role)) continue;
    const named=dropRefreshNamed(data,entry.id,node.rank);
    assert.ok(named.length,node.id+':'+entry.id);
    const result=rollBattleLoot(data,{},node.id,1,[enemy],()=>0);
    assert.equal(result.gear.length,role==='midboss'?1:2);
    assert.equal(result.gear[0].rarity,'rare');
    assert.equal(Object.keys(result.gear[0].affixes).length,2);
    if(result.gear.length===2){
      assert.equal(result.gear[1].rarity,'common');
      assert.equal(definitionForInstance(data,result.gear[1]).unique,false);
      assert.equal(definitionForInstance(data,result.gear[1]).star,node.rank);
    }
    assert.equal(result.gear[0].enh,0);
    assert.equal(definitionForInstance(data,result.gear[0]).star,node.rank);
    assert.ok(named.some(({def})=>def.id===result.gear[0].id));
    assert.deepEqual(result.materials.filter(m=>m.id.startsWith('mana_star_')).map(m=>m.id),['mana_star_'+node.rank]);
    count++;
  }
  assert.equal(count,59);
});

test('刷新の工房は制作を拒否し、固定効果付きドロップの全再付与は枠を維持する',()=>{
  const game=createNewGame(data,defaultPartySpecs(data));
  const sword=data.equipment.get('sword_t2');
  assert.equal(canCraft(data,game,sword),false);
  assert.throws(()=>craft(data,game,sword),/制作は廃止/);
  for(const namedDropGeneration of [2,3]){
    const loot=rollBattleLoot(data,game,'map1_well',3,[{monsterId:'map1_well_keeper',boss:true}],()=>.4,{ruleSnapshot:{worldVersion:2,dropRarityGeneration:1,namedDropGeneration,dropLineupGeneration:data.dropRefreshRoleIdentityVersion}});
    const gear=loot.gear[0], count=Object.keys(gear.affixes).length;
    assert.ok(count>0);
    const expected=namedDropGeneration===3?NAMED_BALANCE.get(gear.id).fixed:{'TYPE_BONUS:amorphous':12};
    assert.deepEqual(definitionForInstance(data,gear).intrinsicEffects,expected);
    game.storage.gear.push(gear);
    game.storage.materials.enchant_powder=10;
    enchant(data,game,gear,null,seededRng(92));
    assert.equal(Object.keys(gear.affixes).length,count);
    assert.deepEqual(definitionForInstance(data,gear).intrinsicEffects,expected);
    assert.equal(gear.rarity,'rare');
    assert.equal(gear.dropRarityGeneration,1);
    assert.ok(gear.dropRefresh);
  }
});

test('新規遠征の戦利品は戦闘中や未帰還時に図鑑へ確定せず、読込後の帰還で一度だけ入る',()=>{
  let fixture;
  for(let seed=1;seed<=30;seed++){
    const storage=new MemoryStorage(), session=new GameSession({storage});
    session.startNew(createNewGame(data,defaultPartySpecs(data)));
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:Math.imul(seed,0x45d9f3b)>>>0});
    for(let i=0;i<3;i++){
      startNextBattle(data,session);
      if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
      session.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
      const result=afterBattle(data,session);
      assert.ok(!result.loot.gathered?.length);
    }
    if(session.run.backpack.gear.length && session.run.backpack.materials.mana_star_1>=3){fixture={session,storage};break;}
  }
  assert.ok(fixture);
  const {session,storage}=fixture;
  const manaBefore=session.game.storage.materials.mana_star_1??0;
  const manaCarried=session.run.backpack.materials.mana_star_1;
  const carried=session.run.backpack.gear;
  assert.ok(carried.length);
  for(const item of carried){
    assert.ok(!session.game.storage.gear.some(gear=>item.uid===gear.uid));
    assert.ok(!session.game.catalog.gear.includes(item.id));
  }
  const resumed=new GameSession({storage}); resumed.load(data);
  assert.ok(resumed.run.backpack.gear.every(g=>g.dropRefresh));
  returnToTown(data,resumed);
  const settled=new GameSession({storage}); settled.load(data);
  for(const item of carried){
    assert.equal(settled.game.storage.gear.filter(g=>g.uid===item.uid).length,1);
    assert.ok(settled.game.catalog.gear.includes(item.id));
  }
  assert.equal(settled.game.storage.materials.mana_star_1,manaBefore+manaCarried);
  assert.equal(settled.run,null);
});

test('共通プールの全銘柄は0〜6枠を取得でき、同じ枠に固定効果が入らない',()=>{
  for(let star=1;star<=7;star++) {
    const leaves=dropRefreshPool(data,star,0);
    for(const leaf of leaves) for(const [i,def] of leaf.defs.entries()) {
      let draw=0;
      // First roll succeeds, then select this leaf and this exact named item within it.
      const gear=rollDropRefreshGear(data,{}, {monsterId:'slime'},star,()=>{
        return [0,0,(i+.5)/leaf.defs.length,.999][draw++] ?? .55;
      }, row=>row===leaf?1:0);
      assert.equal(gear.id,def.id);
      assert.equal(Object.keys(gear.affixes).length,6,def.id);
      const fixed=definitionForInstance(data,gear).intrinsicEffects ?? {};
      assert.ok(Object.keys(gear.affixes).every(key=>!Object.hasOwn(fixed,key)),def.id);
    }
  }
});
