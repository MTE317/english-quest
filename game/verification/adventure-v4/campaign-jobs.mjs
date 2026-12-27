// Synthetic-answer native arena and job-change transactions. The admission,
// victory and rollback rules match game/js/pages/challenge-page.js. No job
// unlocks or materials are inserted by this verifier.
import assert from 'node:assert/strict';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,arenaCleared,settleJobArenaVictory} from '../../js/arena-jobs.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {createBattle,makeEnemy,finishBattle} from '../../js/battle.js';
import {partyCanAct,gearDef} from '../../js/character.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {jobMaterials} from '../../js/job-materials.js';
import {jobChangeFee,changeJobAndRecommend,availableJobs} from '../../js/growth.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';

export function challengeJobArena(data,session,accuracy,seed,tier) {
  assert(!session.run&&inheritanceCanChallenge(session.game,tier.id)&&!arenaCleared(session.game,tier.id));
  assertExpeditionWeight(data,session.game,null);
  recoverTownParty(data,session.game);
  assert(partyCanAct(session.game));
  const horizonMpBudget=horizonAllowance(data,session.game);
  session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,
    inheritanceGateVersion:INHERITANCE_GATE_VERSION,arenaTier:tier.id,label:tier.name,questionPool:['verification-only'],stoneId:'00',
    onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})},run=>{
    pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);
  });
  const run=session.run,bd=enemyActionDataForRun(data,run);
  const enemies=[makeEnemy(bd,tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(run,enemies);
  session.setBattle(createBattle(data,session.game,{enemies,seed,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,
    onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null}));
  const battle=runBattle(data,session.game,session.run.battle,seedFor(seed,'answers'),accuracy,'standard',{maxQuestions:180});
  const row={tier:tier.id,outcome:battle.outcome,questions:battle.questions,correct:battle.correct,unlocked:[]};
  if(battle.outcome==='timeout'){
    session.rollbackRun(g=>recoverTownParty(data,g));return {...row,blocked:true};
  }
  if(battle.outcome==='win'){
    assert.equal(session.run.battle.result,'win');
    session.endBattle((g,r)=>{finishBattle(data,g,r.battle);recordMonsterDefeats(g,r.battle.enemies);});
    session.leaveDungeon((g,r)=>{row.unlocked=settleJobArenaVictory(data,g,r);recoverTownParty(data,g);});
  }else session.rollbackRun(g=>recoverTownParty(data,g));
  assert.equal(session.run,null);
  return row;
}

// Transfer only one member at a time and only to a legally unlocked job.
// Prefer preserving tank/healer coverage, using the UI's explicit payment
// candidates (including authorized upper-grade substitutes).
const plans=[
  [1,'paladin'],[5,'elementalist'],[0,'berserker'],[4,'dancer'],
  [2,'ninja'],[3,'saint'],
];
export function affordableJobChange(data,game,requestedJob=null) {
  const available=new Set(availableJobs(data,game).map(j=>j.id));
  const checks=[];
  for (const [index,id] of plans.filter(([,id])=>requestedJob===null||id===requestedJob)) {
    const m=game.party[index];
    if(!available.has(id)||m.job===id||(m.visitedJobs??[]).includes(id))continue;
    const fee=jobChangeFee(data,m,id),defaultQuote=jobMaterials(data,game,m,id);
    if(!defaultQuote)continue;
    const mana=defaultQuote.mana.find(x=>x.enough);
    // Use the lowest accepted grade first; within a grade take the more
    // abundant family. Never consume a higher essence just because it is rare.
    const grade=x=>Number(x.id.split('_').at(-1));
    const essence=defaultQuote.essences.filter(x=>x.enough).sort((a,b)=>grade(a)-grade(b)||b.owned-a.owned||a.id.localeCompare(b.id))[0];
    checks.push({index,id,fee,mana:defaultQuote.mana,essences:defaultQuote.essences,ready:!!mana&&!!essence&&game.gold>=fee});
    if(!mana||!essence||game.gold-fee<1000)continue;
    const choice={manaId:mana.id,essenceId:essence.id};
    const quote=jobMaterials(data,game,m,id,choice);assert(quote.ready);
    const beforeGold=game.gold,before={...game.storage.materials},previous=m.job;
    changeJobAndRecommend(data,game,index,id,{...choice,expectedManaPayment:quote.manaPayment});
    const member=game.party[index],materials=Object.fromEntries(quote.costs.map(x=>[x.id,x.need]));
    assert.equal(game.gold,beforeGold-fee);
    for(const [key,count] of Object.entries(materials))assert.equal((game.storage.materials[key]??0),(before[key]??0)-count);
    return {checks,change:{index,previous,job:id,fee,materials,weapon:member.equip.weapon?gearDef(data,member.equip.weapon).kind:null}};
  }
  return {checks,change:null};
}
export function nextArenaTier(game) {
  return JOB_ARENA_TIERS.find(t=>!arenaCleared(game,t.id)&&inheritanceCanChallenge(game,t.id)&&Math.min(...game.party.map(m=>m.lv))>=t.recommendedLevel);
}
