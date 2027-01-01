import { expectedSiteBossTuning } from './step8-placement-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { createBattle, nextTurn, setPending, resolvePending, battleRewards } from '../js/battle.js';
import { makeEncounter } from '../js/encounter.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, returnToTown } from '../js/dungeon.js';
import { worldDataForRun } from '../js/world-journey.js';
import { GameSession, isRetiredTrialRun } from '../js/save.js';
import { SAVE_KEY, LEARNING_KEY } from '../js/storage.js';
import { MemoryStorage, seededRng } from './helpers.js';

const current=await loadLiveData({legacyStrongEnemyFixtures:true}), historical=await loadLiveData({legacyWorldFixtures:true});
const fresh=data=>createNewGame(data,defaultPartySpecs(data));
const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
const journal={version:1,entries:[{id:1,date:'2026-12-01',minutes:30}],ticketRanks:['star1'],draws:[],nextId:2};
const chants={records:{x:{s:2}},daily:{a:2}};
const open=storage=>new GameSession({storage,now:()=>1000});

test('現行602階層×2 seedの編成・戦闘開始・行動・APを旧比較経路と同値に保ち、EXPだけD案補正',()=>{
  const a=fresh(current),b=fresh(historical);
  const ids=new Set(current.worldRoutes.nodes.map(n=>n.id));
  const rows=current.dungeonFloors.filter(f=>ids.has(f.dungeonId));
  assert.equal(rows.length,602);
  for(const {dungeonId,floor,lastBattleIsBoss:boss} of rows)for(const seed of [192,217]){
    const opts={boss,season:'all',elites:true};
    const ga=structuredClone(a),gb=structuredClone(b);
    const ea=makeEncounter(current,dungeonId,floor,seededRng(seed),opts);
    const eb=expectedSiteBossTuning(dungeonId,makeEncounter(historical,dungeonId,floor,seededRng(seed),opts));
    const at=dungeonId+':'+floor+':'+seed;
    assert.deepEqual(ea,eb,at);
    const ba=createBattle(current,ga,{enemies:ea,seed});
    const bb=createBattle(historical,gb,{enemies:eb,seed});
    assert.deepEqual(ba,bb,at);
    for(let i=0;i<3;i++){
      const ta=nextTurn(current,ga,ba),tb=nextTurn(historical,gb,bb);
      assert.deepEqual(ta,tb,at);
      assert.deepEqual(ba,bb,at);
      if(!ta)break;
      const target=ba.enemies.findIndex(e=>e.hp>0);
      const act={type:'attack',target};
      const q={wordId:'lx_r1_001'};
      setPending(ba,act,q);setPending(bb,act,q);
      resolvePending(current,ga,ba,i!==1);resolvePending(historical,gb,bb,i!==1);
      assert.deepEqual(ba,bb,at);
    }
    assert.deepEqual(ga.party,gb.party,at);
    const prior=battleRewards(historical,gb,bb,{dungeonId});
    // The old fixture retains its original reward algorithm; D only scales
    // the current final integer EXP, leaving every other comparison intact.
    assert.deepEqual(battleRewards(current,ga,ba,{dungeonId,collectionXpRate:1}),prior,at);
    const rate=[1,1,1,1.27,.95,1,1.08,.98,1.06,1.01,1.49,.95][current.dungeons.get(dungeonId).rank-1];
    assert.deepEqual(battleRewards(current,ga,ba,{dungeonId}),{...prior,xp:prior.xp.map(x=>Math.round(x*rate))},at);
  }
});

function addOldTraining(game){
  game.xpPerQuestion=100;game.trainingRewardDay=3;game.trainingRewardIds=['old'];
  game.party[0].trainingCredit={xp:0.6,ap:{warrior:0.8,knight:0.8}};
}
function checkNoTraining(game){
  for(const k of ['xpPerQuestion','trainingRewardDay','trainingRewardIds'])assert.equal(game[k],undefined);
  assert.ok(game.party.every(m=>m.trainingCredit===undefined));
}
test('旧訓練の記録を現行ゲームと復元元から除去し、戦闘中再開・取得済み経験値と学習履歴を維持',()=>{
  const storage=new MemoryStorage();storage.setItem(LEARNING_KEY,learning);
  const s=open(storage),g=fresh(current);
  g.studyJournal=journal;g.chants=chants;s.startNew(g);
  startRun(current,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(current,s);
  const battle=structuredClone(s.run.battle);
  const partyProgress=game=>game.party.map(m=>({lv:m.lv,xp:m.xp,ap:m.ap}));
  const before=structuredClone(partyProgress(s.game));
  addOldTraining(s.game);addOldTraining(s.run.snapshot);assert.ok(s.save());
  const resumed=open(storage);
  normalizeGame(current,resumed.game,resumed.run);
  checkNoTraining(resumed.game);checkNoTraining(resumed.run.snapshot);
  assert.deepEqual(partyProgress(resumed.game),before);
  assert.deepEqual(resumed.run.battle,battle);
  while(resumed.run.state==='ready'||resumed.run.battle){
    if(!resumed.run.battle)startNextBattle(current,resumed);
    if(resumed.run.state==='bounty_choice')chooseWorldBounty(current,resumed,'skip',resumed.run.bountyEncounter.instanceId);
    resumed.run.battle.enemies.forEach(e=>{e.hp=0;});resumed.run.battle.result='win';
    afterBattle(current,resumed);flushPendingLoot(current,resumed);
  }
  assert.equal(resumed.run.state,'cleared');
  returnToTown(current,resumed);
  const saved=open(storage);
  checkNoTraining(saved.game);
  assert.equal(saved.game.cleared.map1_grassland,1);
  assert.deepEqual(saved.game.studyJournal,journal);assert.deepEqual(saved.game.chants,chants);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('廃止された育成遠征を現行に変換せず、旧比較の計測経路は維持する',()=>{
  const s=open(new MemoryStorage());s.startNew(fresh(current));
  startRun(current,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  s.run.training=true;
  const before=structuredClone(s.state);
  assert.throws(()=>normalizeGame(current,s.game,s.run),/育成遠征/);
  assert.throws(()=>worldDataForRun(current,s.run),/育成遠征/);
  assert.deepEqual(s.state,before);
  // The independent historical fixture uses its own archived revision IDs.
  const archived={...s.run,enemyStatRevisions:historical.encounterStatPreview.active};
  assert.doesNotThrow(()=>worldDataForRun(historical,archived));
  const g=fresh(historical);addOldTraining(g);
  normalizeGame(historical,g);
  assert.equal(g.xpPerQuestion,100);
});

test('旧仮戦闘の取り消しは確認後のみ可能で、保存失敗時は元の進行を維持し、再試行で仮報酬だけ戻す',()=>{
  const storage=new MemoryStorage();storage.setItem(LEARNING_KEY,learning);
  const s=open(storage),g=fresh(current);
  g.gold=12345;s.startNew(g);
  const before=structuredClone(s.game);
  s.enterDungeon({dungeonId:'trial_dungeon',stoneId:null});
  s.game.gold+=1000;s.game.party[0].xp+=30;s.game.storage.materials.trial_mat=1;
  s.game.studyJournal=journal;s.game.chants=chants;
  assert.ok(s.save());
  const resumed=open(storage);
  assert.ok(isRetiredTrialRun(resumed.run));assert.equal(isRetiredTrialRun({dungeonId:'map1_grassland',worldVersion:2}),false);
  assert.equal(isRetiredTrialRun({dungeonId:'trial_dungeon',challenge:true}),false);
  const state=structuredClone(resumed.state),raw=storage.getItem(SAVE_KEY),write=storage.setItem.bind(storage);
  storage.setItem=(k,v)=>{if(k===SAVE_KEY)throw Error('quota');write(k,v);};
  assert.throws(()=>resumed.rollbackRun(town=>normalizeGame(current,town)),/保存できなかった/);
  assert.deepEqual(resumed.state,state);assert.equal(storage.getItem(SAVE_KEY),raw);
  storage.setItem=write;
  resumed.rollbackRun(town=>normalizeGame(current,town));
  const saved=open(storage);assert.equal(saved.run,null);
  assert.equal(saved.game.gold,before.gold);assert.deepEqual(saved.game.party,before.party);
  assert.deepEqual(saved.game.storage,before.storage);
  assert.deepEqual(saved.game.studyJournal,journal);assert.deepEqual(saved.game.chants,chants);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('セーブ確認画面に仮戦闘・仮報酬の生成経路を公開しない',()=>{
  const save=readFileSync(new URL('../js/pages/save-page.js',import.meta.url),'utf8');
  const dungeon=readFileSync(new URL('../js/pages/dungeon-page.js',import.meta.url),'utf8');
  assert.doesNotMatch(save,/session\.(?:enterDungeon|setBattle|endBattle|wipe)\(|trial_mat|gainXp/);
  assert.match(save,/confirm\(/);assert.doesNotMatch(save,/session\.rollbackRun\(/);assert.match(save,/session\.deleteSave\(/);
  assert.match(dungeon,/!canResumeWorldExpedition\(session.run\)/);
  assert.match(save,/!canResumePublicRun\(session.run\)/);
});
