// Verification only: seed and instrument the same engine/settlement flow as challenge-page.js.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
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
 if(arm==='str180'){
  assert.equal(t.rank,1); assert.equal(enemy.str,240);
  enemy.str=180;
  if(Number.isFinite(enemy.baseStats?.str))enemy.baseStats.str=180;
 }
 if(arm==='hp-12'){tune('hp');tune('maxHp');}
 if(arm==='power-12'){tune('str');tune('mag');}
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
function collect(head,paths){
 const snapshots=[],attempts=[],campaigns=[];
 for(const path of paths){
  const file=path.split('/').filter(Boolean),artifact=file.at(-2);
  assert.match(artifact,/^stages-(standard|normal-only|fast|beginner|tactical|collector)-(65|80|95)-(balanced|physical|magic|defense|control)-(4501|4701)$/);
  const rate=Number(artifact.split('-').at(-3)),j=read(path);
  assert.equal(j.commit,head);assert.equal(j.economyStep4.arm,'A');assert.equal(j.publicAudit,true);
  for(const x of Object.values(j.results))for(const r of x.runs){
   const key=artifact+':'+r.seedIndex;
   const snap=r.step5Snapshots??[];assert(snap.length,'native run contains no earned snapshots');
   const wins=new Set();
   for(const a of r.eq683.arena??[]){
    assert.equal(a.tier,wins.size+1);
    if(a.outcome==='win'){assert.equal(a.newJobs,[9,9,9,9,6][a.tier-1]);wins.add(a.tier);}
    else assert.equal(a.newJobs,0);
    attempts.push({key,acquisitionAccuracy:rate,...a});
   }
   campaigns.push({key,acquisitionAccuracy:rate,battles:r.battles,arenaWins:[...wins],starReached:Math.max(...snap.map(s=>s.star))});
   for(const p of snap){
    assert.equal(p.diary,false);assert.equal(p.source.campaignCommit,head);
    assert.equal(p.game.party.length,6);
    for(const [i,m] of p.game.party.entries())assert.equal(m.ap,p.metrics.apStarting[i]+p.metrics.apEarned[i]-p.metrics.apSpent[i]);
    if(p.stage==='S0'){
     const pending=p.source.pending;
     if(!pending||pending.gold||pending.gear||Object.values(pending.materials??{}).some(Boolean))continue;
    }
    if(p.goldSpendable!==p.game.gold)continue;
    snapshots.push({...p,key,acquisitionAccuracy:rate});
   }
  }
 }
 assert.equal(new Set(campaigns.map(p=>p.key)).size,campaigns.length);
 return {head,campaigns,snapshots,attempts};
}
if(process.argv[2]==='collect'){
 const [head,out,...paths]=process.argv.slice(3);assert(paths.length);
 const all=collect(head,paths);
 writeFileSync(out,JSON.stringify(all)+'\n');
 write({campaigns:all.campaigns.length,states:all.snapshots.length,arenaAttempts:all.attempts.length});
}else if(process.argv[2]==='audit760'){
 const [rateStr,...paths]=process.argv.slice(3), rate=Number(rateStr);
 const data=await loadLiveData(),t=JOB_ARENA_TIERS[0], starter=literalFixture(data);
 assert([65,80,95].includes(rate));
 const subjects=[];
 for(const path of paths){
  const j=read(path);
  for(const row of Object.values(j.results))for(const run of row.runs){
   const attempts=(run.eq683.arena??[]).filter(a=>a.preArena);
   for(const t of JOB_ARENA_TIERS){
     const forTier=attempts.filter(a=>a.tier===t.rank), n=forTier.length;
     if(!n)continue;
     for(const [phase,a] of (n===1 ? [['first',forTier[0]]] : [['first',forTier[0]],['last',forTier.at(-1)]])){
       subjects.push({key:basename(path)+':'+run.seedIndex,t,phase,profile:row.profile,p:{game:a.preArena,goldSpendable:a.preArena.gold}, originBattle:a.battle, originResult:a.outcome});
     }
   }
  }
 }
 subjects.push({key:'literal',t,phase:'starter',p:starter});
 for(const s of subjects)for(let i=0;i<(s.phase==='starter'?60:12);i++){
  const seed=seedFor('arena760-independent',s.key,s.t.rank,i);
  const results={control:replay(data,s.p,s.t,seed,rate,'control',{instrument:false,profile:s.profile})};
  if(s.t.rank===1) results.str180=replay(data,s.p,s.t,seed,rate,'str180',{instrument:false,profile:s.profile});
  write({key:s.key,phase:s.phase,tier:s.t.rank,level:lv(s.p),originBattle:s.originBattle,accuracy:rate,seed,results});
 }
}else if(process.argv[2]==='smoke'){
 const data=await loadLiveData(), p=literalFixture(data),t=JOB_ARENA_TIERS[0];
 assert(!eligible(p.game,JOB_ARENA_TIERS[1]));
 assert.throws(()=>grantArenaJobs(data,structuredClone(p.game),JOB_ARENA_TIERS[1].id));
 const seed=5421581,before=replay(data,p,t,seed,80,'control',{maxQuestions:20,instrument:false});
 const after=replay(data,p,t,seed,80,'control',{maxQuestions:20,reload:true});
 const omit=({actions,executed,skillUses,skillKinds,skillExecutions,statusEntries,...rest})=>rest;
 assert.deepEqual(omit(before),omit(after),'optional observers or reload changed outcome');
 assert.equal(Object.values(after.actions).reduce((a,b)=>a+b,0),after.questions);
 let fled=false;
 for(let k=1;k<=16&&!fled;k++){
  const {session}=encounter(data,p,t,k,'control',{reload:true});
  const pre=structuredClone(rewardState(session.game)),b=session.run.battle;
  for(let i=0;i<6&&!b.result;i++){
   if(!nextTurn(data,session.game,b)||!prepareQuizAction(data,session.game,b))continue;
   setPending(b,{type:'flee'},{wordId:'arena-qa-only'});resolvePending(data,session.game,b,true);
  }
  if(b.result!=='fled')continue;
  settleArenaFlee(session,g=>recoverTownParty(data,g));
  assert(!session.run);assert.deepEqual(rewardState(session.game),pre);fled=true;
 }
 assert(fled,'engine smoke test did not produce a flee event');
 write({smoke:true,warded:after.statusEntries.ally,fled,baseline:after.outcome});
}else{
 const [path,rank,accuracy,cohort,trials='6']=process.argv.slice(2);
 const t=JOB_ARENA_TIERS.find(v=>v.rank===Number(rank));
 assert(t&&[65,80,95].includes(+accuracy)&&['screen','holdout'].includes(cohort)&&Number.isInteger(+trials)&&+trials>0);
 const data=await loadLiveData(),source=read(path);
 assert.match(source.head,/^[0-9a-f]{40}$/);
 const groups=Map.groupBy(source.snapshots.filter(p=>p.acquisitionAccuracy===80&&eligible(p.game,t)),p=>p.key);
 for(const [key,rows] of groups){
  const order=[...rows].sort((a,b)=>a.metrics.battles-b.metrics.battles||lv(a)-lv(b)||a.stage.localeCompare(b.stage));
  const first=order[0],last=order.at(-1);
  const phases=first===last?[['earliest',first]]:[['earliest',first],['latest',last]];
  for(const [phase,p] of phases)for(let i=0;i<+trials;i++){
   const seed=seedFor('arena-current-744',cohort,t.rank,key,i);
   const arms=['control','expert','owned-resistance','warning-guard',...(t.rank>=4?['hp-12','power-12']:[])];
   const results=Object.fromEntries(arms.map(arm=>[arm,replay(data,p,t,seed,+accuracy,arm)]));
   write({rank:t.rank,key,cohort,phase,level:lv(p),battles:p.metrics.battles,star:p.star,stage:p.stage,sourceKind:p.source.kind,
    preClearJobs:p.game.unlockedJobs?.length??0,accuracy:+accuracy,seed,results});
  }
 }
 write({coverage:true,rank:t.rank,cohort,accuracy:+accuracy,eligibleCampaigns:groups.size,attempts:source.attempts.filter(a=>a.tier===t.rank)});
}
