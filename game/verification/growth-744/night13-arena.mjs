// Verification only: seed and instrument the same engine/settlement flow as challenge-page.js.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,arenaBossRunAction,arenaJobsActive,arenaCanChallenge,arenaCleared,grantArenaJobs} from '../../js/arena-jobs.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {createBattle,finishBattle,makeEnemy,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {GameSession} from '../../js/save.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {settleArenaFlee} from '../../js/arena-retreat.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {availableJobs} from '../../js/growth.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {canEquip,equipFromStorage,equipmentRequiredLevel,gearDef,gearEffects,partyCanAct} from '../../js/character.js';

const lv=p=>Math.min(...p.game.party.map(m=>m.lv));
const eligible=(g,t)=>arenaCanChallenge(g,t.id)&&!arenaCleared(g,t.id);

function write(v){console.log(JSON.stringify(v));}
function read(path){const b=readFileSync(path);return JSON.parse((path.endsWith('.gz')?gunzipSync(b):b).toString());}
function goldAp(g){return [g.gold,...g.party.map(m=>m.ap)];}
function literalFixture(data){const g=createNewGame(data,defaultPartySpecs(data));return {game:g,goldSpendable:g.gold};}
function rewardState(g){return {gold:g.gold,items:g.items,gear:g.storage.gear,materials:g.storage.materials,ap:g.party.map(m=>m.ap),xp:g.party.map(m=>[m.lv,m.xp]),jobs:g.unlockedJobs,clears:g.jobArenaClears};}
function rawResistance(data,m,g){
 if(!g)return 0;
 return Object.entries(gearEffects(g,gearDef(data,g),data,m)).reduce((n,[key,value])=>
 n+(key==='STATUS_RES'||key==='ALL_STATUS_RES'?2*value:key.startsWith('STATUS_RES:')?value:0),0);
}
// One legal swap of already banked non-weapon gear. This is a practical package
// comparison (other stats may also change), not isolation of the proc formula.
function resistanceSwap(data,g){
 const moves=[];
 for(const [slotIndex,m] of g.party.entries())for(const slot of Object.keys(m.equip??{})){
  if(slot==='weapon'||slot==='offhand')continue;
  for(const item of g.storage.gear){
   const gain=rawResistance(data,m,item)-rawResistance(data,m,m.equip[slot]);
   if(gain>0&&canEquip(data,m,slot,item).ok)moves.push({slotIndex,slot,uid:item.uid,gain});
  }
 }
 moves.sort((a,b)=>b.gain-a.gain||a.slotIndex-b.slotIndex||a.slot.localeCompare(b.slot)||String(a.uid).localeCompare(String(b.uid)));
 const top=moves[0]; if(!top)return null;
 equipFromStorage(data,g,g.party[top.slotIndex],top.slot,top.uid);
 return {slotIndex:top.slotIndex,slot:top.slot,rawResistanceGain:top.gain};
}
function assertEligibleLoadout(data,g,t){
 assert.equal(g.party.length,6);
 assert(arenaJobsActive(data)&&eligible(g,t));
 const opened=new Set(availableJobs(data,g).map(j=>j.id));
 const future=new Set(JOB_ARENA_TIERS.slice(t.rank-1).flatMap(x=>x.jobs));
 assert([...opened].every(id=>!future.has(id)),'future reward already unlocked');
 assert(g.party.every(m=>opened.has(m.job)));
 for(const m of g.party){
  for(const item of Object.values(m.equip??{}).filter(Boolean)){
   const def=gearDef(data,item);assert(def,'unknown equipped gear');
   assert(m.lv>=equipmentRequiredLevel(def,data),'equipped gear below current minimum');
  }
  for(const id of m.learned??[]){
   const s=data.skills.get(id); assert(s,'unknown learned skill');
   assert(!future.has(s.job??s.jobId),'future reward skill already learned');
  }
 }
 assertExpeditionWeight(data,g,null);
}
function encounter(data,p,t,seed,arm,{reload=false}={}){
 const g=structuredClone(p.game);g.gold=p.goldSpendable;
 const resistance=arm==='owned-resistance'?resistanceSwap(data,g):null;
 if(arm==='owned-resistance'&&!resistance)return {coverage:'no legal owned resistance upgrade'};
 assertEligibleLoadout(data,g,t);recoverTownParty(data,g);assert(partyCanAct(g));
 const storage=new MemoryStorage();let session=new GameSession({storage,now:()=>1});
 assert(session.startNew(g));
 const budget=horizonAllowance(data,session.game);
 session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,
  arenaTier:t.id,label:t.name,questionPool:['arena-qa-only'],onHitStackingGeneration:activeOnHitStacking(data),...(budget&&{horizonMpBudget:budget})},run=>{
   pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);
 });
 const run=session.run, enemy=makeEnemy(enemyActionDataForRun(data,run),t.enemyId,{lv:t.recommendedLevel,boss:true});
 applyEnemyConcepts(run,[enemy]);
 const tune=(field)=>{enemy[field]=Math.round(enemy[field]*.88);
  if(Number.isFinite(enemy.baseStats?.[field]))enemy.baseStats[field]=Math.round(enemy.baseStats[field]*.88);};
 if(arm==='hp-12'){tune('hp');tune('maxHp');}
 if(arm==='power-12'){tune('str');tune('mag');}
 const scaled=(field,factor)=>{enemy[field]=Math.round(enemy[field]*factor);if(Number.isFinite(enemy.baseStats?.[field]))enemy.baseStats[field]=Math.round(enemy.baseStats[field]*factor);};
 if(arm==='power-24'){scaled('str',.76);scaled('mag',.76);}
 if(arm==='defenses-24'){scaled('def',.76);scaled('res',.76);}
 session.setBattle(createBattle(data,session.game,{enemies:[enemy],seed,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,
  onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null}));
 if(reload){
  assert(session.save());
  const before=JSON.parse(JSON.stringify(session.run.battle));
  session=new GameSession({storage,now:()=>2});
  assert.equal(arenaBossRunAction(session.run),'keep');
  assert.deepEqual(session.run.battle,before);
 }
 return {session,resistance};
}
function replay(data,p,t,seed,accuracy,arm,{reload=false,maxQuestions=220,instrument=true,profile='standard'}={}){
 const prepared=encounter(data,p,t,seed,arm,{reload});
 if(prepared.coverage)return prepared;
 const {session,resistance}=prepared,b=session.run.battle;
 const pre=structuredClone(rewardState(session.game)), resources=goldAp(session.game);
 const actions={},executed={},skillUses={},skillKinds={},skillExecutions={},statusEntries={ally:{},enemy:{}};
 const inc=(x,k)=>x[k]=(x[k]??0)+1;
 const stats=runBattle(data,session.game,b,seed,accuracy/100,arm==='expert'?'expert':profile,{
  maxQuestions,priorityDiagnostic:arm==='warning-guard'?{guardOnVisibleWarning:true}:null,
  onAction:instrument?x=>{
   inc(actions,x.type);
   if(x.verifiedExecution&&!x.blocked)inc(executed,x.type);
   if(x.type==='skill'&&!x.blocked){
    const skill=data.skills.get(x.skillId);
    inc(skillUses,x.skillId);inc(skillKinds,skill?.isFinal?'ultimate':skill?.kind??'unknown');
    if(x.verifiedExecution)inc(skillExecutions,x.skillId);
   }
  }:null,
  onStatusEnter:instrument?x=>inc(statusEntries[x.side],x.id):null,
 });
 let newly=[];
 if(stats.outcome==='win'){
  session.endBattle((game,r)=>{finishBattle(data,game,r.battle);recordMonsterDefeats(game,r.battle.enemies);});
  session.leaveDungeon(game=>{newly=grantArenaJobs(data,game,t.id);recoverTownParty(data,game);});
  assert.deepEqual(newly,[...t.jobs]);
  assert.deepEqual(grantArenaJobs(data,session.game,t.id),[]);
 }else if(stats.outcome==='fled'){
  settleArenaFlee(session,game=>recoverTownParty(data,game));
  assert.deepEqual(rewardState(session.game),pre);
 }else {
  session.rollbackRun(game=>recoverTownParty(data,game));
  assert.deepEqual(rewardState(session.game),pre);
 }
 assert(!session.run);
 assert.deepEqual(goldAp(session.game),resources);
 return {...stats,actions,executed,skillUses,skillKinds,skillExecutions,statusEntries,resistance,newJobs:newly.length};
}

const [rankArg,v, countArg,...paths]=process.argv.slice(2);
const rank=+rankArg,trials=+countArg,t=JOB_ARENA_TIERS.find(t=>t.rank===rank);
assert(t&&rank<=3&&['screen','holdout'].includes(v)&&Number.isInteger(trials)&&trials>0);
const data=await loadLiveData();
let subjects=[];
for(const p of paths){
 const j=read(p);
 assert(j.publicAudit&&j.economyStep4.arm==='A');
 const currentExpected='57f4c2bcc697c1c479ccbf032fc54bf89efd22b4', archivedExpected='9647a80d5adbc0860dd756257249855b577d6463';
 assert([currentExpected,archivedExpected].includes(j.commit),'unexpected fixture source');
 for(const c of Object.values(j.results))for(const r of c.runs){
  const observed=r.eq683.arena.filter(x=>x.tier===rank&&x.preArena);
  for(const [phase,a] of [['first',observed[0]],['last',observed.length>1?observed.at(-1):null]]){
   if(!a)continue;
   const acquired=j.commit===currentExpected ? 'native-100' : 'archived';
   subjects.push({acquired,source:j.commit,key:c.profile+':'+c.rate+':'+r.seedIndex+':'+phase,phase,originBattle:a.battle,originOutcome:a.outcome,p:{game:a.preArena,goldSpendable:a.preArena.gold},profile:c.profile});
  }
 }
}
if(rank===1)subjects.push({acquired:'literal',key:'literal',phase:'starter',p:literalFixture(data),profile:'standard'});
for(const u of subjects)for(let k=0;k<trials;k++){
 const seed=seedFor('night13-arena',rank,v,u.key,k);
 const arms=['control','power-12','power-24','defenses-24','owned-resistance','warning-guard'];
 const results=Object.fromEntries(arms.map(arm=>[arm,replay(data,u.p,t,seed,100,arm,{instrument:false,profile:u.profile})]));
 for(const x of Object.values(results))if(!x.coverage)assert.equal(x.correct,x.questions,'actual answer path was not 100%');
 write({rank,seed,cohort:v,key:u.key,acquired:u.acquired,acquiredOn:u.source,phase:u.phase,originBattle:u.originBattle,originOutcome:u.originOutcome,lv:lv(u.p),accuracy:100,results});
}
write({coverage:true,rank,cohort:v,subjects:subjects.length,trials,acquisitionWarning:'Archived states have historical accuracy; replay itself uses 100%; literal fixture is rank1 only.'});
