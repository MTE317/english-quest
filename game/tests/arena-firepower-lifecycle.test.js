import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {availableJobs} from '../js/growth.js';
import {JOB_ARENA_TIERS,JOB_ARENA_BOSS_VERSION,JOB_ARENA_VERSION,arenaBossRunAction,arenaCanChallenge,grantArenaJobs} from '../js/arena-jobs.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,resolvePending,setPending,finishBattle} from '../js/battle.js';
import {applyEnemyConcepts,activeEnemyConceptRevision} from '../js/enemy-concepts.js';
import {enemyActionDataForRun,pinEnemyActionCounts} from '../js/enemy-action-order.js';
import {activeOnHitStacking} from '../js/on-hit-status.js';
import {horizonAllowance} from '../js/horizon-skill-refresh.js';
import {recoverTownParty} from '../js/town-recovery.js';
import {recordMonsterDefeats} from '../js/monster-knowledge.js';
import {settleArenaFlee} from '../js/arena-retreat.js';

const data=await loadLiveData();
function begin(s,t,seed){
  assert(arenaCanChallenge(s.game,t.id));
  recoverTownParty(data,s.game);
  s.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,arenaTier:t.id,label:t.name,
    questionPool:['EQ00-B-W042'],onHitStackingGeneration:activeOnHitStacking(data),horizonMpBudget:horizonAllowance(data,s.game)},r=>{
    pinEnemyActionCounts(data,r);r.enemyConceptRevision=activeEnemyConceptRevision(data);
  });
  const r=s.run,e=makeEnemy(enemyActionDataForRun(data,r),t.enemyId,{lv:t.recommendedLevel,boss:true});
  applyEnemyConcepts(r,[e]);
  s.setBattle(createBattle(data,s.game,{enemies:[e],seed,canFlee:true,healingRulesGeneration:r.healingRulesGeneration??0,
    onHitStackingGeneration:r.onHitStackingGeneration??0,horizonMpBudget:r.horizonMpBudget??null}));
  return s.run.battle;
}

test('闘技場5階級：現在マスターから出現し、保存後もSTR・MAGを維持。失敗／逃亡は未解放、勝利のみ階級順に一度限り',()=>{
  const storage=new MemoryStorage();let s=new GameSession({storage});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  const get=(g)=>({gold:g.gold,xp:g.party.map(m=>m.xp),ap:g.party.map(m=>m.ap),items:g.items,stash:g.storage});
  for(const [i,t] of JOB_ARENA_TIERS.entries()){
    assert.equal(availableJobs(data,s.game).length,[8,17,26,35,44][i]);
    if(i<4)assert.equal(arenaCanChallenge(s.game,JOB_ARENA_TIERS[i+1].id),false);
    const before=structuredClone(get(s.game));
    const unlocks=structuredClone(s.game.unlockedJobs);
    let b=begin(s,t,111+i);
    const fixed=data.monsters.get(t.enemyId).fixedStats;
    assert.deepEqual([b.enemies[0].str,b.enemies[0].mag],[fixed.str,fixed.mag]);
    if(nextTurn(data,s.game,b)&&prepareQuizAction(data,s.game,b)){
      setPending(b,{type:'attack',target:0},{wordId:'EQ00-B-W042'});resolvePending(data,s.game,b,true);
    }
    assert(s.save());const resumed=structuredClone(s.run.battle);
    s=new GameSession({storage});
    assert.deepEqual(s.run.battle,resumed);
    s.run.battle.result='lose';s.game.gold=0;s.game.items={};
    s.rollbackRun(g=>recoverTownParty(data,g));
    assert.deepEqual(get(s.game),before);
    assert.deepEqual(s.game.unlockedJobs,unlocks);

    b=begin(s,t,211+i);b.result='fled';s.game.gold=0;s.game.items={};
    assert(s.save());s=new GameSession({storage});
    settleArenaFlee(s,g=>recoverTownParty(data,g));
    assert.deepEqual(get(s.game),before);
    assert.deepEqual(s.game.unlockedJobs,unlocks);

    b=begin(s,t,311+i);b.enemies[0].hp=0;b.result='win';
    s.endBattle((g,r)=>{finishBattle(data,g,r.battle);recordMonsterDefeats(g,r.battle.enemies);});
    s=new GameSession({storage});
    assert.equal(s.run.battlesDone,1);assert.equal(s.run.battle,null);
    s.leaveDungeon(g=>{assert.equal(grantArenaJobs(data,g,t.id).length,[9,9,9,9,6][i]);recoverTownParty(data,g);});
    assert.deepEqual(get(s.game),before);
    assert.deepEqual(grantArenaJobs(data,s.game,t.id),[]);
    assert.equal(s.game.catalog.defeats[t.enemyId],1);
  }
  assert.equal(availableJobs(data,s.game).length,50);
});

test('調整前に開始済みの闘技場戦闘は敵火力を保存し、新しい挑戦だけに調整値を使う',()=>{
  const file=new URL('../verification/enemy-firepower/arena-adopted.json',import.meta.url);
  const {changes}=JSON.parse(readFileSync(file,'utf8'));
  for(const {id,stat,before,after} of changes){
    const t=JOB_ARENA_TIERS.find(x=>x.enemyId===id);
    const storage=new MemoryStorage();let s=new GameSession({storage});
    s.startNew(createNewGame(data,defaultPartySpecs(data)));
    for(const p of JOB_ARENA_TIERS.slice(0,t.rank-1))grantArenaJobs(data,s.game,p.id);
    const b=begin(s,t,41);
    assert.equal(b.enemies[0][stat],after);
    b.enemies[0][stat]=before;
    assert(s.save());s=new GameSession({storage});
    assert.equal(s.run.battle.enemies[0][stat],before);
    assert.equal(arenaBossRunAction(s.run),'keep');
    s.rollbackRun(g=>recoverTownParty(data,g));
    assert.equal(begin(s,t,41).enemies[0][stat],after);
  }
});
