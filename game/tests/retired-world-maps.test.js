import { expectedSiteBossTuning } from './step8-placement-fixture.js';
import {installWorldEconomy} from '../js/world-economy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { allowedDungeons, startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown } from '../js/dungeon.js';
import { worldEntries, exitChoices, worldDataForRun } from '../js/world-journey.js';
import { makeEncounter } from '../js/encounter.js';
import { rollBattleLoot } from '../js/loot.js';
import { catalogMonsters } from '../js/monster-catalog.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY } from '../js/storage.js';
import { MemoryStorage, seededRng } from './helpers.js';

const current = await loadLiveData({legacyStrongEnemyFixtures:true,materialCleanup:false});
// Compare retirement behavior under identical economy rules; STEP5 has its own price tests.
const historical = installWorldEconomy(await loadLiveData({legacyWorldFixtures:true}));
const currentIds = new Set(current.worldRoutes.nodes.map(n=>n.id));
const oldIds = new Set([...historical.legacyWorldRoutes.nodes,...historical.previousWorldRoutes.nodes].map(n=>n.id));
const fresh = data => createNewGame(data,defaultPartySpecs(data));

test('公開版は旧2地図20地点を登録せず、現行123地点602戦闘定義、ドロップと敵図鑑を維持',()=>{
  assert.equal(current.currentWorldOnly,true);
  assert.equal(historical.legacyWorldRoutes.nodes.length,13);
  assert.equal(historical.previousWorldRoutes.nodes.length,7);
  assert.equal(oldIds.size,20);
  assert.deepEqual(current.worldRoutes,historical.worldRoutes);
  assert.equal(currentIds.size,123);
  assert.equal(current.dungeons.size,123);
  assert.equal(current.dungeonFloors.length,602);
  assert.equal(current.dropTables.size,123);
  const legacySourceIds=[...historical.dungeons.keys()].filter(id=>!currentIds.has(id)&&!oldIds.has(id));
  assert.equal(legacySourceIds.length,61);
  assert.ok(legacySourceIds.every(id=>!current.dungeons.has(id)&&!current.dropTables.has(id)));
  assert.equal(current.worldSourceTemplates.dungeons.size,22);
  assert.ok([...oldIds].every(id=>!current.dungeons.has(id)&&!current.dropTables.has(id)));
  for(const id of currentIds){
    assert.deepEqual(current.dungeons.get(id),historical.dungeons.get(id));
    assert.deepEqual(current.dropTables.get(id),historical.dropTables.get(id));
  }
  const rows=data=>data.dungeonFloors.filter(f=>currentIds.has(f.dungeonId));
  assert.equal(rows(current).length,602);
  assert.deepEqual(rows(current),rows(historical));
  const monsters=data=>catalogMonsters(data).map(m=>({...m,dungeons:m.dungeons.filter(id=>!oldIds.has(id)).sort()}));
  assert.deepEqual(monsters(current),monsters(historical));
  assert.deepEqual(current.rewardProfiles,historical.rewardProfiles);
});

test('全602戦闘階層で同じ2 seedの編成・戦利品が一致する',()=>{
  for(const row of current.dungeonFloors.filter(f=>currentIds.has(f.dungeonId)))for(const seed of [192,217]){
    const {dungeonId,floor,lastBattleIsBoss:boss}=row;
    const opt={boss,season:'all',elites:true};
    const a=makeEncounter(current,dungeonId,floor,seededRng(seed),opt);
    const b=expectedSiteBossTuning(dungeonId,makeEncounter(historical,dungeonId,floor,seededRng(seed),opt));
    assert.deepEqual(a,b,dungeonId+':'+floor);
    assert.deepEqual(rollBattleLoot(current,fresh(current),dungeonId,floor,a,seededRng(seed)),
      rollBattleLoot(historical,fresh(historical),dungeonId,floor,b,seededRng(seed)),dungeonId+':'+floor);
  }
});

test('始まりのストーン・地域別出発・すべての方向選択・旧試遊への入場制限を保持',()=>{
  const g=fresh(current);
  assert.deepEqual(allowedDungeons(current,g).map(n=>n.id),['map1_grassland']);
  assert.deepEqual(allowedDungeons(current,{}),[]);
  g.worldJourney.stones=current.worldRoutes.stones.map(s=>s.id);
  g.worldJourney.visited=current.worldRoutes.nodes.map(n=>n.key);
  g.worldJourney.seen=[...g.worldJourney.visited];
  for(const stone of current.worldRoutes.stones){
    assert.deepEqual(worldEntries(current,g,stone.id),worldEntries(historical,g,stone.id));
  }
  for(const n of current.worldRoutes.nodes){
    const run={dungeonId:n.id,bossDefeated:true};
    assert.deepEqual(exitChoices(current,g,run),exitChoices(historical,g,run));
  }
  const s=new GameSession({storage:new MemoryStorage()});
  s.startNew(fresh(current));
  assert.throws(()=>startRun(current,s,{dungeonId:'windward_plain',stoneId:'00',seed:1}),/ダンジョン windward_plain がない/);
  assert.equal(s.run,null);
});

test('現行v5の戦闘中再開・旧地図記録の整理・帰還と学習記録を保持する',()=>{
  const storage=new MemoryStorage(),open=()=>new GameSession({storage,now:()=>1000});
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const s=open(),game=fresh(current);
  assert.equal(game.legacyRouteAccess,undefined);
  assert.equal(game.introRouteVersion,undefined);
  s.startNew(game);
  startRun(current,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(current,s);
  const activeMap=structuredClone(s.game.worldJourney),snapshotMap=structuredClone(s.run.snapshot.worldJourney);
  const battle=structuredClone(s.run.battle);
  s.game.legacyRouteAccess=['windward_plain'];s.game.introRouteVersion=1;
  s.game.returnFeatherRetired=true;s.game.worldJourney.previous={version:1};
  s.run.snapshot.worldJourney.legacy={version:1};
  assert.ok(s.save());
  const resumed=open();
  normalizeGame(current,resumed.game,resumed.run);
  assert.deepEqual(resumed.run.battle,battle);
  assert.deepEqual(resumed.game.worldJourney,activeMap);
  assert.deepEqual(resumed.run.snapshot.worldJourney,snapshotMap);
  for(const key of ['legacyRouteAccess','introRouteVersion','returnFeatherRetired'])assert.equal(resumed.game[key],undefined);
  while(resumed.run.state==='ready'||resumed.run.battle){
    if(!resumed.run.battle)startNextBattle(current,resumed);
    if(resumed.run.state==='bounty_choice')chooseWorldBounty(current,resumed,'skip',resumed.run.bountyEncounter.instanceId);
    resumed.run.battle.enemies.forEach(e=>{e.hp=0;});resumed.run.battle.result='win';
    afterBattle(current,resumed);flushPendingLoot(current,resumed);
  }
  assert.equal(resumed.run.state,'cleared');
  returnToTown(current,resumed);
  const saved=open();assert.equal(saved.run,null);assert.equal(saved.game.cleared.map1_grassland,1);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('旧地図の進行を現行へ誤変換しない。現行の敵世代の遠征再開は保持',()=>{
  const game=fresh(current);
  game.worldJourney={version:1,stones:['legacy']};
  const before=structuredClone(game);
  assert.throws(()=>normalizeGame(current,game),/初期化/);
  assert.deepEqual(game,before);
  assert.throws(()=>worldDataForRun(current,{worldVersion:1,dungeonId:'world_a'}),/初期化/);
  assert.throws(()=>worldDataForRun(current,{worldVersion:2,dungeonId:'region1_a'}),/初期化/);
  // 世代固定は、最新の戦闘調整が入っても既存の遠征を再開するために必要。
  const previous=historical.previousEnemyRedesignWorld;
  const oldRun={worldVersion:2,worldLayout:'map1',worldEncounterRevision:previous.worldRoutes.encounterRevision};
  assert.throws(()=>worldDataForRun(current,oldRun),/初期化/);
  assert.equal(worldDataForRun(historical,oldRun).worldRoutes.encounterRevision,previous.worldRoutes.encounterRevision);
});
