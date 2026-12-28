import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame,normalizeSessionGame} from '../js/game-state.js';
import {startRun,afterBattle,flushPendingLoot,startNextBattle,chooseWorldBounty,returnToTown} from '../js/dungeon.js';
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
  const now=fresh(current),previous=fresh(comparison);
  assert.equal(now.worldJourney.discoveryVersion,1);
  assert.equal(now.materialCleanupVersion,2);
  delete now.materialCleanupVersion;
  delete now.worldJourney.discoveryVersion;
  delete previous.worldJourney.shards;
  assert.deepEqual(now,previous);
});

test('現行公開版では旧4人編成を6人に自動変換しない',()=>{
  const game=fresh(current);game.party.length=4;
  const before=structuredClone(game);
  assert.throws(()=>normalizeGame(current,game),/現行v5の進行形式/);
  assert.deepEqual(game,before);
  assert.doesNotThrow(()=>normalizeGame(comparison,game));
  assert.equal(game.party.length,6);
});

test('旧探索方式のv5実セーブは移行せず初期化でき、学習を維持する',()=>{
  const storage=new MemoryStorage();
  storage.setItem(SAVE_KEY,original);
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const session=new GameSession({storage});
  const before=structuredClone(session.state);
  assert.throws(()=>normalizeSessionGame(current,session),/初期化/);
  assert.deepEqual(session.state,before);
  assert.equal(storage.getItem(SAVE_KEY),original);
  assert.equal(session.save(),false);
  assert.ok(session.deleteSave());
  assert.ok(session.startNew(fresh(current)));
  assert.equal(session.game.worldJourney.discoveryVersion,1);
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
    const storage=new MemoryStorage(),session=new GameSession({storage});
    session.startNew(fresh(current));
    startRun(current,session,{dungeonId:"map1_grassland",stoneId:"00",seed:192});
    startNextBattle(current,session);
    const bad=structuredClone(session.state);
    change(bad);
    storage.setItem(SAVE_KEY,JSON.stringify(bad));
    const raw=storage.getItem(SAVE_KEY),before=structuredClone(bad);
    assert.throws(()=>normalizeGame(current,bad.game,bad.run),/現行v5|旧敵編成/);
    assert.deepEqual(bad,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
