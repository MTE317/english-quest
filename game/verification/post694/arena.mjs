import {grantFixtureArenaJobs,markFixtureArenaGate} from '../job-arena/fixtures.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { readSnapshots } from '../difficulty-step5/replay.mjs';
import { runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';
import { JOB_ARENA_TIERS, arenaCanChallenge, grantArenaJobs } from '../../js/arena-jobs.js';
import { createBattle, makeEnemy } from '../../js/battle.js';
import { assertExpeditionWeight } from '../../js/equipment-weight.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { availableJobs } from '../../js/growth.js';
import { applyEnemyConcepts } from '../../js/enemy-concepts.js';
import { activeOnHitStacking } from '../../js/on-hit-status.js';

const [filename,acc,saltArg,nArg='3',scope='all',policy='ordinary']=process.argv.slice(2);
const accuracy=Number(acc),salt=Number(saltArg),n=Number(nArg);
assert([65,80,95,100].includes(accuracy)&&Number.isInteger(n)&&n>=1);
assert(['all','native-open'].includes(scope));
assert(['ordinary','opening-observe','guard-opening','guard-warning'].includes(policy));
const data=await loadLiveData();
assert.equal(data.balance.enemy_concept_revision,1);
const corpus=readSnapshots(filename).filter(p=>!p.diary&&p.game.party.length===6);
function trial(p,tier,seed,revision){
  const g=structuredClone(p.game);
  const naturallyOpen=arenaCanChallenge(g,tier.id);
  if(g.jobArenaClears?.[tier.id])return null;
  if(!naturallyOpen && scope==='native-open')return null;
  if(!naturallyOpen){
    for(const prior of JOB_ARENA_TIERS.slice(0,tier.rank-1))grantFixtureArenaJobs(data,g,prior.id);
  }
  markFixtureArenaGate(g,tier.id);
  assert(arenaCanChallenge(g,tier.id));
  const legal=new Set(availableJobs(data,g).map(j=>j.id));
  if(g.party.some(m=>!legal.has(m.job)))return null;
  try{assertExpeditionWeight(data,g,null)}catch{return null}
  recoverTownParty(data,g);
  const enemy=makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true});
  applyEnemyConcepts({enemyConceptRevision:revision},[enemy]);
  const battle=createBattle(data,g,{enemies:[enemy],seed,canFlee:true,horizonMpBudget:horizonAllowance(data,g),onHitStackingGeneration:activeOnHitStacking(data)});
  const diagnostic=policy==='ordinary'?{}:{priorityDiagnostic:{guardOpening:policy==='guard-opening',guardOnVisibleWarning:policy==='guard-warning'}};
  const {openingOrder:_,...r}=runBattle(data,g,battle,seed,accuracy/100,p.profile,diagnostic);
  let unlocked=0;
  if(r.outcome==='win'){unlocked=grantArenaJobs(data,g,tier.id).length;assert.deepEqual(grantArenaJobs(data,g,tier.id),[]);}
  else assert(!g.jobArenaClears?.[tier.id]);
  return {supportActive:battle.playerSupportRules?.version===1,source:naturallyOpen?'native-open':'prior-clear-conditioned',unlocked,...r};
}
for(const tier of JOB_ARENA_TIERS){
  const allowed=new Map();
  for(const p of corpus.filter(p=>p.star===tier.rank)){
    const key=[p.stage,p.profile,p.composition,p.partySeed].join(':');
    if(!allowed.has(key))allowed.set(key,p);
  }
  for(const p of allowed.values())for(let k=0;k<n;k++){
    const seed=seedFor(salt,tier.rank,p.stage,p.profile,p.composition,p.partySeed,k);
    const current=trial(p,tier,seed,1);
    if(!current)continue;
    console.log(JSON.stringify({tier:tier.rank,stage:p.stage,profile:p.profile,partySeed:p.partySeed,
      composition:p.composition??'balanced',accuracy,salt,seed,policy,level:p.game.party.reduce((s,g)=>s+g.lv,0)/6,current}));
  }
}
