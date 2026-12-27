import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { LEARNING_KEY } from '../js/storage.js';
import { MemoryStorage } from './helpers.js';
import { startRun, startNextBattle } from '../js/dungeon.js';

const data = await loadLiveData({adventureV4:false});
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('旧G・旧AP・少人数・旧強化石は変換せず、自動保存を止める。明示初期化は学習を保持する', () => {
  for (const mutate of [
    g => {g.goldVersion=0;},
    g => {g.party[0].apVersion=0;g.party[0].ap={warrior:10};},
    g => {g.party.pop();},
    g => {g.storage.materials.enhancement_stone=10;},
    g => {g.storage.materials.fragment_rare=10;},
  ]) {
    const storage=new MemoryStorage(), session=new GameSession({storage});
    const game=fresh();game.studyJournal={version:1,entries:[]};mutate(game);
    storage.setItem(LEARNING_KEY,'{"v":2,"words":{}}');
    assert.ok(session.startNew(game));
    const before=structuredClone(session.state),raw=storage.getItem(SAVE_KEY);
    assert.throws(()=>normalizeSessionGame(data,session),/初期化/);
    assert.equal(session.save(),false);assert.deepEqual(session.state,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
    assert.ok(session.deleteSave());assert.ok(session.startNew(fresh()));
    const reloaded=new GameSession({storage});
    normalizeSessionGame(data,reloaded);
    assert.equal(reloaded.game.party.length,6);assert.equal(reloaded.game.gold,fresh().gold);
    assert.deepEqual(reloaded.game.studyJournal,game.studyJournal);
    assert.equal(storage.getItem(LEARNING_KEY),'{"v":2,"words":{}}');
  }
});

test('新しい遠征は現行出発枠だけを保存し、戦闘中のチェックポイントをそのまま再開する',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage}),g=fresh();
  g.items.element_guard_g1=1;
  assert.ok(s.startNew(g));
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192,incenseSelection:{combat:{id:'element_guard_g1',target:'fire'}}});
  startNextBattle(data,s);
  const restored=new GameSession({storage});
  normalizeSessionGame(data,restored);
  assert.deepEqual(restored.game.worldJourney.lastDeparture.slots,{combat:{id:'element_guard_g1',target:'fire'}});
  assert.equal(restored.game.worldJourney.lastDeparture.alchemy,undefined);
  assert.equal(restored.game.worldJourney.lastDeparture.resistance,undefined);
  assert.deepEqual(restored.run.battle,s.run.battle);
});

test('旧闘技場は自動敗退・勝利精算せず、初期化以外の書き込みを拒否する',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(fresh());
  s.enterDungeon({challenge:'arena',jobArenaVersion:1,jobArenaBossVersion:1,arenaTier:'job_arena_1'});
  const before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  assert.throws(()=>normalizeSessionGame(data,s),/旧闘技場/);
  assert.throws(()=>s.rollbackRun(),/再開できない/);
  assert.equal(s.save(),false);
  assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  assert.ok(s.deleteSave());
});

test('公開画面は旧独立遠征を再開対象にせず、現行遠征・闘技場は再開候補にする', async () => {
  const {canResumeWorldExpedition,canResumePublicRun}=await import('../js/ui/current-run-view.js');
  for (const run of [null,{dungeonId:'trial_dungeon'}, {dungeonId:'mossy_cave',backpack:{}},
    {worldVersion:1,worldLayout:'map1',backpack:{}},{worldVersion:2,backpack:{}},
    {worldVersion:2,worldLayout:'map1',backpack:{},training:true}]) {
    assert.equal(canResumeWorldExpedition(run),false);
    assert.equal(canResumePublicRun(run),false);
  }
  const s=new GameSession({storage:new MemoryStorage()});s.startNew(fresh());
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:201});
  assert.equal(canResumeWorldExpedition(s.run),true);
  assert.equal(canResumePublicRun(s.run),true);
  assert.equal(canResumeWorldExpedition({challenge:'arena'}),false);
  assert.equal(canResumePublicRun({challenge:'arena'}),true);
});
