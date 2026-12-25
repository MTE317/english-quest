// Diagnostic: after an actual first arena win, measure affordable native job change on owned gear.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { readSnapshots } from '../difficulty-step5/replay.mjs';
import { runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';
import { JOB_ARENA_TIERS, arenaCanChallenge, grantArenaJobs } from '../../js/arena-jobs.js';
import { makeEnemy, createBattle } from '../../js/battle.js';
import { assertExpeditionWeight } from '../../js/equipment-weight.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { applyEnemyConcepts } from '../../js/enemy-concepts.js';
import { activeOnHitStacking } from '../../js/on-hit-status.js';
import { availableJobs, changeJobAndRecommend, isLearned, jobSkills, learnBlock, learnAndEquipSkill } from '../../js/growth.js';

const [infile,accuracyArg='80',cohortArg='1',nArg='3']=process.argv.slice(2);
const accuracy=Number(accuracyArg),n=Number(nArg),cohort=Number(cohortArg);
assert([65,80,95].includes(accuracy)&&[1,2].includes(cohort)&&n>0);
const d=await loadLiveData();
assert.equal(d.balance.enemy_concept_revision,1);
const corpus=readSnapshots(infile).filter(p=>!p.diary&&p.game.party.length===6);
const unlocked=g=>new Set(availableJobs(d,g).map(j=>j.id));
const affordable=g=>{try{assertExpeditionWeight(d,g,null);return true;}catch{return false;}};
function fight(g,tier,seed,profile){
  assert(affordable(g));
  recoverTownParty(d,g);
  const e=makeEnemy(d,tier.enemyId,{lv:tier.recommendedLevel,boss:true});
  applyEnemyConcepts({enemyConceptRevision:1},[e]);
  const b=createBattle(d,g,{enemies:[e],seed,canFlee:true,horizonMpBudget:horizonAllowance(d,g),onHitStackingGeneration:activeOnHitStacking(d)});
  return runBattle(d,g,b,seed,accuracy/100,profile);
}
const compact=o=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','itemsUsed','endingKnockouts'].map(k=>[k,o[k]??null]));
const ap=g=>g.party.reduce((sum,m)=>sum+(m.ap??0),0);
function prepare(g,jobs){
  // Fixed, outcome-blind rule: first merchant-affordable trial of each new job, on the highest AP character.
  return jobs.flatMap(job=>{
    for(const i of g.party.map((_,i)=>i).sort((a,b)=>(g.party[b].ap??0)-(g.party[a].ap??0)||a-b)){
      const draft=structuredClone(g);
      try{changeJobAndRecommend(d,draft,i,job);}catch{continue;}
      if(!affordable(draft))continue;
      const member=draft.party[i];
      // Pay real AP, with no invented starting gear or extra AP. Learn up to 3 legal low-stage skills.
      let learned=0;
      for(const s of jobSkills(d,job,member).sort((a,b)=>a.stage-b.stage||a.id.localeCompare(b.id))){
        if(learned>=3||isLearned(member,s)||learnBlock(d,member,s))continue;
        learnAndEquipSkill(d,member,s.id); learned++;
      }
      return [{draft,learned,gold:g.gold-draft.gold,ap:ap(g)-ap(draft)}];
    }
    return [];
  });
}
for(const tier of JOB_ARENA_TIERS){
  const eligible=corpus.filter(p=>p.star===tier.rank&&arenaCanChallenge(p.game,tier.id)&&!(p.game.jobArenaClears?.[tier.id]>0)
    &&p.game.party.every(m=>unlocked(p.game).has(m.job))&&affordable(p.game));
  const sample=new Map();
  for(const p of eligible){const k=[p.stage,p.profile,p.composition,p.partySeed].join(':');if(!sample.has(k))sample.set(k,p);}
  const strata={tier:tier.rank,accuracy,cohort,eligible:sample.size,firstWin:0,followups:0};
  for(const p of sample.values())for(let k=0;k<n;k++){
    const seed=seedFor(cohort,p.partySeed,p.stage,tier.rank,k);
    const g=structuredClone(p.game);
    if(fight(g,tier,seed,p.profile).outcome!=='win')continue;
    const jobs=grantArenaJobs(d,g,tier.id);
    if(!jobs.length)continue;
    strata.firstWin++;
    // Do not pick a job based on battle outcome. At most 2 options in the official unlock order.
    const trials=prepare(g,jobs).slice(cohort===1?0:2,cohort===1?2:4);
    for(const [j,{draft,learned,gold,ap:spent}] of trials.entries()){
      const next=JOB_ARENA_TIERS[tier.rank]??tier;
      if(!arenaCanChallenge(g,next.id))continue;
      assert(arenaCanChallenge(draft,next.id));
      const alt=seedFor(seed,'after',j);
      const control=fight(structuredClone(g),next,alt,p.profile);
      const changed=fight(draft,next,alt,p.profile);
      console.log(JSON.stringify({type:'pair',tier:tier.rank,followupTier:next.rank,stage:p.stage,accuracy,cohort,seed:alt,partySeed:p.partySeed,paidGold:gold,paidAp:spent,learned,control:compact(control),changed:compact(changed)}));
      strata.followups++;
    }
  }
  console.log(JSON.stringify({type:'coverage',...strata}));
}
