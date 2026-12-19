// Controlled first-challenge replay: only truly eligible native game states.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots} from '../difficulty-step5/replay.mjs';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {JOB_ARENA_TIERS,arenaCanChallenge,arenaCleared,grantArenaJobs} from '../../js/arena-jobs.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {createBattle,makeEnemy} from '../../js/battle.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {availableJobs} from '../../js/growth.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';

const [filename, trials='6', rank='0', accuracy='80']=process.argv.slice(2);
assert([65,80,95].includes(Number(accuracy))&&Number.isInteger(+trials)&&+trials>0&&[0,1,2,3,4,5].includes(+rank));
const data=await loadLiveData(), revision=activeEnemyConceptRevision(data);
const corpus=readSnapshots(filename).filter(p=>!p.diary&&p.source?.campaignCommit==='91df84c72b18c82dc2991c0e7f044a0dbe9da7ed');
assert(corpus.length);
const legal=(g,t)=>arenaCanChallenge(g,t.id)&&!arenaCleared(g,t.id);
const levels=p=>p.game.party.map(m=>m.lv);
const lv=p=>Math.min(...levels(p));
const key=p=>[p.source?.route,p.partySeed].join(':');
function fight(p,tier,seed,policy){
 const g=structuredClone(p.game);
 g.gold=p.goldSpendable;
 assert(legal(g,tier)); assertExpeditionWeight(data,g,null);
 const jobs=new Set(availableJobs(data,g).map(j=>j.id));
 assert(g.party.every(m=>jobs.has(m.job)));
 recoverTownParty(data,g);
 const run={enemyConceptRevision:revision}; pinEnemyActionCounts(data,run);
 const e=makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true});
 applyEnemyConcepts(run,[e]);
 const b=createBattle(data,g,{enemies:[e],seed,canFlee:true,onHitStackingGeneration:activeOnHitStacking(data),horizonMpBudget:horizonAllowance(data,g)});
 const {outcome,questions,rounds,knockouts,mpSpent,hpSpent,itemsUsed,guards}=runBattle(data,g,b,seed,Number(accuracy)/100,policy,{maxQuestions:220});
 let newJobs=0;
 if(outcome==='win'){
  newJobs=grantArenaJobs(data,g,tier.id).length;
  assert.equal(newJobs,tier.jobs.length);
  assert.deepEqual(grantArenaJobs(data,g,tier.id),[]);
 } else assert(!arenaCleared(g,tier.id));
 return {outcome,questions,rounds,knockouts,mpSpent,hpSpent,itemsUsed,guards,newJobs};
}
for(const t of JOB_ARENA_TIERS.filter(t=>!Number(rank)||t.rank===Number(rank))){
 const groups=Map.groupBy(corpus.filter(p=>legal(p.game,t)),key);
 for(const [series,rows] of groups){
  const order=[...rows].sort((a,b)=>a.metrics.battles-b.metrics.battles||lv(a)-lv(b)||a.stage.localeCompare(b.stage));
  const first=order[0],last=order.at(-1);
  const states=first===last?[['earliest',first]]:[['earliest',first],['latest',last]];
  for(const [phase,p] of states)for(let i=0;i<Number(trials);i++){
   const seed=seedFor('earned-arena-723',t.rank,series,i),results={baseline:fight(p,t,seed,'standard'),support:fight(p,t,seed,'expert')};
   console.log(JSON.stringify({rank:t.rank,series,phase,level:lv(p),battles:p.metrics.battles,stage:p.stage,star:p.star,accuracy:Number(accuracy),seed,results}));
  }
 }
 console.log(JSON.stringify({rank:t.rank,eligibleCampaigns:groups.size,accuracy:Number(accuracy)}));
}
