import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle} from '../js/dungeon.js';
import {nextTurn} from '../js/battle.js';
import {quoteAdventureEffectsV4,adventureContextV4} from '../js/adventure-effects-v4.js';
import {rollBattleLoot} from '../js/loot.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';

const data=await loadLiveData();
const dungeonId='map1_grassland';
function defeat(seed, petrify){
  const game=createNewGame(data,defaultPartySpecs(data));
  const session=new GameSession({storage:new MemoryStorage()}); session.startNew(game);
  const quote=quoteAdventureEffectsV4(game,adventureContextV4(data,game,dungeonId),[]);
  startRun(data,session,{dungeonId,seed,adventureSelection:[],adventureQuote:quote});
  startNextBattle(data,session);
  const b=session.run.battle;
  assert(b.enemies.every(e=>!e.rare));
  b.enemies.forEach(e=>{ if(petrify)e.statuses.petrify={turns:99,n:1}; else e.hp=0; });
  assert.equal(nextTurn(data,session.game,b),null);
  assert.equal(b.result,'win');
  const result=afterBattle(data,session);
  return {loot:result.loot,defeats:session.game.catalog.defeats};
}

test('石化勝利でも素材当選を失わない',()=>{
  const game=createNewGame(data,defaultPartySpecs(data)),session=new GameSession({storage:new MemoryStorage()});
  session.startNew(game);const quote=quoteAdventureEffectsV4(game,adventureContextV4(data,game,dungeonId),[]);
  startRun(data,session,{dungeonId,seed:112,adventureSelection:[],adventureQuote:quote});startNextBattle(data,session);
  const run=session.run,dead=structuredClone(run.battle.enemies),stone=structuredClone(dead);
  dead.forEach(e=>e.hp=0);stone.forEach(e=>e.statuses.petrify={turns:99,n:1});
  const a=rollBattleLoot(data,structuredClone(game),dungeonId,run.floor,dead,()=>0,{ruleSnapshot:run});
  const b=rollBattleLoot(data,structuredClone(game),dungeonId,run.floor,stone,()=>0,{ruleSnapshot:run});
  assert(a.materials.length>0);
  assert.deepEqual(b.materials,a.materials);
});

test('現行の遠征で石化勝利も素材抽選・討伐記録はHP0の勝利と一致',()=>{
  // Across multiple seeds at least one ordinary material award is present.
  let awarded=0;
  for(const seed of [112,113,114,115,116,117,118,119]){
    const dead=defeat(seed,false),stone=defeat(seed,true);
    awarded+=dead.loot.materials.length;
    assert.deepEqual(stone.loot.materials,dead.loot.materials);
    assert.deepEqual(stone.loot.gear,dead.loot.gear);
    assert.equal(stone.loot.gold,dead.loot.gold);
    assert.deepEqual(stone.defeats,dead.defeats);
  }
  assert(awarded>0);
});
test('未勝利時の石化は従来どおり討伐に含めず、勝利時のみ含める',()=>{
  const enemies=[{monsterId:'a',hp:10,statuses:{petrify:{turns:99}}},{monsterId:'b',hp:0},{monsterId:'c',hp:0,fled:true,rare:{}}];
  const loss={},win={};
  recordMonsterDefeats(loss,enemies);
  recordMonsterDefeats(win,enemies,{won:true});
  assert.deepEqual(loss.catalog.defeats,{b:1});
  assert.deepEqual(win.catalog.defeats,{a:1,b:1});
  assert.deepEqual(win.catalog.rareEscapes,{c:1});
});
