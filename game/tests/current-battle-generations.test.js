import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame,normalizeSessionGame} from '../js/game-state.js';
import {afterBattle,flushPendingLoot,startNextBattle,chooseWorldBounty,returnToTown} from '../js/dungeon.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY,LEARNING_KEY} from '../js/storage.js';
import {MemoryStorage} from './helpers.js';

const current=await loadLiveData();
const comparison=await loadLiveData({legacyBattleFixtures:true});
// Actual v5 created by the first v5 public release (4ebb839, #762),
// not a current game with its generation marker manually changed.
// Default party, map1_grassland, seed 192, first battle started.
const original=readFileSync(new URL('./fixtures/v5-first-release-run.json',import.meta.url),'utf8');
const fresh=data=>createNewGame(data,defaultPartySpecs(data));

test('公開版はv5初版から固定の世代を新規作成時に保持し、比較版と同じ状態になる',()=>{
  assert.equal(current.currentBattleOnly,true);
  assert.equal(current.previousEnemyRedesignWorld,undefined);
  assert.equal(current.previousMap1Encounter,undefined);
  assert.ok(comparison.previousEnemyRedesignWorld);
  assert.deepEqual(fresh(current),fresh(comparison));
});

test('現行公開版では旧4人編成を6人に自動変換しない',()=>{
  const game=fresh(current);game.party.length=4;
  const before=structuredClone(game);
  assert.throws(()=>normalizeGame(current,game),/現行v5の進行形式/);
  assert.deepEqual(game,before);
  assert.doesNotThrow(()=>normalizeGame(comparison,game));
  assert.equal(game.party.length,6);
});

test('v5初版の実セーブを読み込み、★7遠征をそのまま再開し報酬・帰還・学習を保持',()=>{
  const storage=new MemoryStorage();
  storage.setItem(SAVE_KEY,original);
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const session=new GameSession({storage,now:()=>1000});
  const battle=structuredClone(session.run.battle);
  const before=structuredClone(session.game);
  const expected=JSON.parse(original);
  normalizeGame(comparison,expected.game,expected.run);
  normalizeSessionGame(current,session);
  assert.deepEqual(session.game,expected.game);
  assert.deepEqual(session.run,expected.run);
  assert.deepEqual(session.run.battle,battle);
  assert.equal(session.run.introEquipmentTrialMaxStar,7);
  assert.equal(session.game.gold,before.gold);
  assert.deepEqual(session.game.party.map(m=>m.equip),before.party.map(m=>m.equip));
  while(session.run.state==='ready'||session.run.battle){
    if(!session.run.battle)startNextBattle(current,session);
    if(session.run.state==='bounty_choice')chooseWorldBounty(current,session,'skip',session.run.bountyEncounter.instanceId);
    session.run.battle.enemies.forEach(e=>{e.hp=0;});
    session.run.battle.result='win';
    afterBattle(current,session);
    flushPendingLoot(current,session);
  }
  assert.equal(session.run.state,'cleared');
  returnToTown(current,session);
  const saved=new GameSession({storage});
  assert.equal(saved.run,null);
  assert.equal(saved.game.cleared.map1_grassland,1);
  normalizeSessionGame(current,saved);
  assert.equal(saved.game.introEquipmentTrialMaxStar,12);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('旧世代が混入した場合は変更や書き戻しをする前に拒否する',()=>{
  for(const change of [
    s=>{s.game.combatRulesGeneration=0;},
    s=>{s.game.party[0].equipmentRulesGeneration=0;},
    s=>{s.run.snapshot.equipmentWeightGeneration=0;},
    s=>{s.run.affixRulesGeneration=1;},
    s=>{s.run.battle.healingRulesGeneration=0;},
    s=>{s.run.worldEncounterRevision='world-enemy-v3';},
  ]){
    const storage=new MemoryStorage(),bad=JSON.parse(original);
    change(bad);
    storage.setItem(SAVE_KEY,JSON.stringify(bad));
    const raw=storage.getItem(SAVE_KEY),before=structuredClone(bad);
    assert.throws(()=>normalizeGame(current,bad.game,bad.run),/現行v5|旧敵編成/);
    assert.deepEqual(bad,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
