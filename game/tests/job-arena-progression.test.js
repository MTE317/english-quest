import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {availableJobs,changeJob,jobChangeFee} from '../js/growth.js';
import {unlockJob,discoverJobs} from '../js/temple.js';
import {JOB_ARENA_TIERS,inheritanceCanChallenge,grantArenaJobs,settleJobArenaVictory,arenaCleared,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,arenaBossRunAction} from '../js/arena-jobs.js';
import {makeEnemy,createBattle,finishBattle} from '../js/battle.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {recoverTownParty} from '../js/town-recovery.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {readFileSync} from 'node:fs';
const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
test('公開版は初期8職、闘技場の順番以外では解放できない',()=>{
 const g=fresh();g.gold=1e9;
 assert.equal(availableJobs(data,g).length,8);
 assert.equal(inheritanceCanChallenge(g,JOB_ARENA_TIERS[1].id),false);
 assert.equal(inheritanceCanChallenge(g,JOB_ARENA_TIERS[0].id),false);
 assert.throws(()=>grantArenaJobs(data,g,JOB_ARENA_TIERS[1].id));
 const locked=JOB_ARENA_TIERS[0].jobs[0];
 const invalidSpecs=defaultPartySpecs(data);invalidSpecs[0].job=locked;
 assert.throws(()=>createNewGame(data,invalidSpecs),/初期ジョブのみ/);
 assert.throws(()=>unlockJob(data,g,locked));
 assert.throws(()=>changeJob(data,g,0,locked));
 discoverJobs(data,g,'any',()=>0);
 normalizeGame(data,g);
 assert.equal(availableJobs(data,g).length,8);
 for(const [i,t] of JOB_ARENA_TIERS.entries()){
  g.cleared[t.gateSiteId]=1;
  assert.equal(grantArenaJobs(data,g,t.id).length,i===4?6:9);
  assert.equal(availableJobs(data,g).length,[17,26,35,44,50][i]);
  assert.deepEqual(grantArenaJobs(data,g,t.id),[]);
 }
 assert.equal(g.gold,1e9);
 assert.ok(jobChangeFee(data,g.party[0],locked)>=0);
});
test('旧セーブの購入済み職は維持するが旧闘技場クリアでは進めない',()=>{
 const g=fresh(),id=JOB_ARENA_TIERS[0].jobs[0];
 g.unlockedJobs=[id];g.arenaClears={arena_01:1};
 delete g.templeUnlockVersion; delete g.rankJobOfferingVersion;
 normalizeGame(data,g);assert.equal(availableJobs(data,g).length,9);
 assert.equal(inheritanceCanChallenge(g,JOB_ARENA_TIERS[1].id),false);
});
test('1戦専用ボスは図鑑に登録され、専用画像・行動データを持つ',()=>{
 for(const t of JOB_ARENA_TIERS){
  const e=makeEnemy(data,t.enemyId,{lv:t.recommendedLevel,boss:true});
  assert.equal(e.lv,t.recommendedLevel);assert.ok(e.boss&&e.skillProfile.skills.length>1);
  assert.ok(catalogMonsters(data).some(m=>m.id===t.enemyId));
  const img=readFileSync(new URL('../assets/enemies/'+t.enemyId+'.png',import.meta.url));
  assert.equal(img.subarray(1,4).toString(),'PNG');
 }
});
test('途中保存・勝利後再開・初回報酬のみの精算と敗北ロールバック',()=>{
 const storage=new MemoryStorage();let s=new GameSession({storage});s.startNew(fresh());
 const old=structuredClone(s.game),t=JOB_ARENA_TIERS[0];
 const start=()=>{
  s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:t.id,questionPool:['x']});
  s.setBattle(createBattle(data,s.game,{enemies:[makeEnemy(data,t.enemyId,{boss:true,lv:t.recommendedLevel})],canFlee:false,seed:1}));
 };
 start();s.game.gold=0;s.game.items={};s.run.battle.round=2;assert.equal(s.save(),true);
 s=new GameSession({storage});assert.equal(s.run.battle.round,2);assert.equal(arenaBossRunAction(s.run),'keep');
 s.rollbackRun(g=>recoverTownParty(data,g));
 assert.equal(s.game.gold,old.gold);assert.deepEqual(s.game.items,old.items);assert.equal(availableJobs(data,s.game).length,8);
 start();s.run.battle.enemies[0].hp=0;s.run.battle.result='win';
 s.endBattle((g,r)=>{finishBattle(data,g,r.battle);recordMonsterDefeats(g,r.battle.enemies);});
 s=new GameSession({storage});assert.equal(s.run.battlesDone,1);
 s.leaveDungeon((g,r)=>{settleJobArenaVictory(data,g,r);recoverTownParty(data,g);});
 assert.equal(availableJobs(data,s.game).length,17);assert.ok(arenaCleared(s.game,t.id));
 assert.equal(s.game.gold,old.gold);assert.deepEqual(s.game.storage,old.storage);
 assert.deepEqual(s.game.party.map(m=>[m.xp,m.ap]),old.party.map(m=>[m.xp,m.ap]));
 assert.equal(s.game.medals,old.medals);assert.deepEqual(s.game.titles,old.titles);
 assert.equal(s.game.catalog.defeats[t.enemyId],1);
});

test('現行v5の町・戦闘中・復元元から廃止済み職解放マーカーだけを整理する', async () => {
 const {startRun,startNextBattle}=await import('../js/dungeon.js');
 const storage=new MemoryStorage(),g=fresh(),tier=JOB_ARENA_TIERS[0];
 for(const key of ['templeUnlockVersion','rankJobOfferingVersion','examsPassed']) assert.equal(Object.hasOwn(g,key),false,key);
 g.cleared[tier.gateSiteId]=1;
 grantArenaJobs(data,g,tier.id);
 const setup=new GameSession({storage});setup.startNew(g);
 startRun(data,setup,{dungeonId:'map1_grassland',stoneId:'00',seed:317});startNextBattle(data,setup);
 for(const state of [setup.game,setup.run.snapshot]){
  state.templeUnlockVersion=1;state.rankJobOfferingVersion=1;state.examsPassed=['historical'];
 }
 assert.ok(setup.save());
 const resumed=new GameSession({storage}),before=structuredClone(resumed.state);
 for(const state of [before.game,before.run.snapshot]){
  delete state.templeUnlockVersion;delete state.rankJobOfferingVersion;
 }
 normalizeGame(data,resumed.game,resumed.run);
 assert.deepEqual(resumed.game,before.game);
 assert.deepEqual(resumed.run,before.run);
 assert.equal(availableJobs(data,resumed.game).length,17);
 assert.ok(resumed.save());
 const again=new GameSession({storage});
 normalizeGame(data,again.game,again.run);
 assert.deepEqual(again.game,resumed.game);
 assert.deepEqual(again.run,resumed.run);
});
