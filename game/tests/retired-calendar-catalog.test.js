import { expectedSiteBossTuning } from './step8-placement-fixture.js';
import {readFileSync} from 'node:fs';
import {installWorldDifficulty} from '../js/world-difficulty.js';
import {installWorldEconomy} from '../js/world-economy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown} from '../js/dungeon.js';
import {makeEncounter} from '../js/encounter.js';
import {rollBattleLoot} from '../js/loot.js';
import {worldDataForRun} from '../js/world-journey.js';
import {GameSession} from '../js/save.js';
import {LEARNING_KEY} from '../js/storage.js';
import {MemoryStorage,seededRng} from './helpers.js';

const current=await loadLiveData({legacyStrongEnemyFixtures:true,materialCleanup:false});
// Compare retirement behavior under identical economy and difficulty rules.
const difficulty=JSON.parse(readFileSync(new URL('../../data/world_difficulty.json',import.meta.url),'utf8'));
const comparison=installWorldDifficulty(installWorldEconomy(await loadLiveData({legacyCalendarFixtures:true})),difficulty);
const fresh=data=>createNewGame(data,defaultPartySpecs(data));

test('固定ラベルと旧CSVで現行マスターが一致し、旧世代は比較専用になる',()=>{
  assert.equal(current.seasonCalendarRetired,true);
  assert.deepEqual(current.seasons,comparison.seasons);
  assert.equal(current.seasons.length,4);
  for(const key of ['worldRoutes','facilities','rewardProfiles',
    'worldEnemyRedesign','encounterStatPreview','monsterMaterialDrops','extraNamedDrops','equipment']){
    assert.deepEqual(current[key],comparison[key],key);
  }
  const ids=new Set(current.worldRoutes.nodes.map(n=>n.id));
  assert.deepEqual(current.dungeons,new Map([...comparison.dungeons].filter(([id])=>ids.has(id))));
  assert.deepEqual(current.dropTables,new Map([...comparison.dropTables].filter(([id])=>ids.has(id))));
  assert.deepEqual(current.dungeonFloors,comparison.dungeonFloors.filter(f=>ids.has(f.dungeonId)));
  const monsters=data=>[...data.monsters].map(([id,m])=>[id,{...m,dungeons:[...m.dungeons].sort()}]);
  assert.deepEqual(monsters(current),monsters(comparison));
  assert.equal(current.previousEnemyRedesignWorld,undefined);
  assert.equal(current.previousMap1Encounter,undefined);
  assert.ok(comparison.previousEnemyRedesignWorld);
  assert.ok(comparison.previousMap1Encounter);
});

test('通年化済み全602階層の編成・報酬は旧CSV取得時と同一',()=>{
  const floors=current.dungeonFloors.filter(f=>current.worldRoutes.nodes.some(n=>n.id===f.dungeonId));
  assert.equal(floors.length,602);
  const games=[fresh(current),fresh(comparison)];
  for(const row of floors)for(const seed of [192,217]){
    const {dungeonId,floor,lastBattleIsBoss:boss}=row;
    const opts={boss,elites:true};
    const a=makeEncounter(current,dungeonId,floor,seededRng(seed),opts);
    const b=expectedSiteBossTuning(dungeonId,makeEncounter(comparison,dungeonId,floor,seededRng(seed),opts));
    assert.deepEqual(a,b,dungeonId+':'+floor);
    assert.deepEqual(rollBattleLoot(current,structuredClone(games[0]),dungeonId,floor,a,seededRng(seed)),
      rollBattleLoot(comparison,structuredClone(games[1]),dungeonId,floor,b,seededRng(seed)),dungeonId+':'+floor);
  }
});

test('現行遠征の旧日数と季節だけを除去し、戦闘再開・帰還・学習記録を維持',()=>{
  const storage=new MemoryStorage(),open=()=>new GameSession({storage,now:()=>1000});
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const s=open();s.startNew(fresh(current));
  startRun(current,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(current,s);
  const battle=structuredClone(s.run.battle);
  s.game.day=91;s.run.snapshot.day=90;s.run.worldSeason='winter';
  assert.ok(s.save());
  const resumed=open();normalizeGame(current,resumed.game,resumed.run);
  assert.deepEqual(resumed.run.battle,battle);
  assert.equal(resumed.game.day,undefined);
  assert.equal(resumed.run.worldSeason,undefined);
  assert.equal(resumed.run.snapshot.day,undefined);
  while(resumed.run.state==='ready'||resumed.run.battle){
    if(!resumed.run.battle)startNextBattle(current,resumed);
    resumed.run.battle.enemies.forEach(e=>{e.hp=0;});resumed.run.battle.result='win';
    afterBattle(current,resumed);flushPendingLoot(current,resumed);
  }
  returnToTown(current,resumed);
  assert.equal(open().game.day,undefined);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('旧世代遠征の季節・日付は精算まで保持する',()=>{
  const old=comparison.previousEnemyRedesignWorld,s=new GameSession({storage:new MemoryStorage()});
  const g=fresh(old);g.day=61;s.startNew(g);
  startRun(old,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  const days=[s.game.day,s.run.snapshot.day,s.run.worldSeason];
  assert.ok(days[2]);
  const before=structuredClone(s.state);
  assert.throws(()=>normalizeGame(current,s.game,s.run),/新しい探索方式/);
  assert.deepEqual(s.state,before);
  normalizeGame(comparison,s.game,s.run);
  assert.deepEqual([s.game.day,s.run.snapshot.day,s.run.worldSeason],days);
  assert.equal(worldDataForRun(comparison,s.run).worldRoutes.encounterRevision,old.worldRoutes.encounterRevision);
});

test('闘技場の保存からも旧日時項目のみ除去する',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(fresh(current));
  s.enterDungeon({challenge:'arena',jobArenaVersion:1,jobArenaBossVersion:2,arenaTier:'job_arena_1',questionPool:['x']});
  s.game.day=12;s.run.snapshot.day=11;s.run.worldSeason='spring';
  const expected=structuredClone(s.run);
  delete expected.worldSeason;delete expected.snapshot.day;
  normalizeGame(current,s.game,s.run);
  assert.equal(s.game.day,undefined);
  assert.equal(s.run.worldSeason,undefined);
  assert.equal(s.run.snapshot.day,undefined);
  assert.equal(s.run.arenaTier,expected.arenaTier);
  assert.equal(s.run.jobArenaBossVersion,expected.jobArenaBossVersion);
  assert.deepEqual(s.run.questionPool,expected.questionPool);
});
