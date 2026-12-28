// Read-only natural checkpoint replays; no resources, gate flags, job grants or
// result injection. Same native admission/settlement APIs as challenge-page.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {MemoryStorage,realLexicon} from '../../tests/helpers.js';
import {LearningStore} from '../../js/storage.js';
import {arenaReviewWords} from '../../js/study.js';
import {GameSession} from '../../js/save.js';
import {normalizeGame} from '../../js/game-state.js';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,arenaGateStatus,settleJobArenaVictory,newlyAvailableArenaTiers} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,settleChampionVictory,activeArenaTier} from '../../js/arena-champions.js';
import {settleArenaFlee} from '../../js/arena-retreat.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {assertExpeditionWeight,equipmentWeight} from '../../js/equipment-weight.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {partyCanAct,maxHp,maxMp} from '../../js/character.js';
import {createBattle,makeEnemy,finishBattle,nextTurn,prepareQuizAction,setPending,resolvePending,actionOptions} from '../../js/battle.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {availableJobs,changeJobAndRecommend,jobChangeFee,jobSkills,learnBlock,learnSkill,equipBlock,equipSkill,unequipAllSkills,upgradeSkillBlock,upgradeSkill,usedCapacity,capacity} from '../../js/growth.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,continueRun} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
const data=await loadLiveData(),lex=realLexicon(),baseSHA='e0b3ab77a3144aa5bc10478431086e456a0f8592';
const root=process.argv[2];assert(root,'checkpoint directory required');
const files=readdirSync(root).filter(x=>x.startsWith('snap-')).sort().map(x=>join(root,x,'checkpoints.json.gz'));
const candidates=[];
for(const path of files){let buf;try{buf=readFileSync(path)}catch{continue}
 const sha=createHash('sha256').update(buf).digest('hex');
 for(const [key,row]of Object.entries(JSON.parse(gunzipSync(buf)))){
  if(row.baselineSHA!==baseSHA||!key.startsWith('progressive-route'))continue;
  candidates.push({key,path,sha,row});
 }
}
assert(candidates.length);
const firstFor=t=>candidates.find(c=>c.row.game.cleared?.[t.gateSiteId]>0);
const latest=candidates.at(-1);
function inventory(g){return {gold:g.gold,materials:g.storage.materials,gear:g.storage.gear.map(x=>x.uid).sort(),items:g.items,xp:g.party.map(m=>m.xp),ap:g.party.map(m=>m.ap),lv:g.party.map(m=>m.lv),unlocked:g.unlockedJobs,clears:g.jobArenaClears,champions:g.championArenaClears??{}};}
function load(c){
 const storage=new MemoryStorage();for(const [k,v]of c.row.learning)storage.setItem(k,v);
 const words=arenaReviewWords(lex,new LearningStore(storage));
 assert(words.length>0,'current earned review pool empty');
 const game=structuredClone(c.row.game);normalizeGame(data,game);
 const session=new GameSession({storage});session.startNew(game);
 return {session,storage,words,source:{checkpoint:c.path.split('/').at(-2),filename:c.key,sha256:c.sha,trip:c.row.trip,level:game.party[0].lv,reviewWords:words.length,sourceAccuracy:c.row.accuracy}};
}
function start(f,t,seed,isChampion=false){
 let {session}=f;
 assert(!session.run&&!session.readOnly);
 assert(isChampion?championCanChallenge(data,session.game,t.id):inheritanceCanChallenge(session.game,t.id),'not admitted');
 assertExpeditionWeight(data,session.game,session.run);recoverTownParty(data,session.game);assert(partyCanAct(session.game));
 const g=session.game,horizonMpBudget=horizonAllowance(data,g);
 session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,...(isChampion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION}),arenaTier:t.id,label:t.name,questionPool:f.words.map(w=>w.id),stoneId:f.words[0].stoneId,onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})},run=>{pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);});
 const run=session.run;assert.equal(activeArenaTier(run)?.id,t.id);
 const enemies=[makeEnemy(enemyActionDataForRun(data,run),t.enemyId,{lv:t.recommendedLevel,boss:true})];applyEnemyConcepts(run,enemies);
 session.setBattle(createBattle(data,g,{enemies,seed,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null}));
 // Current stored arena battle reopened from same memory storage.
 assert(session.save());const prior=JSON.parse(JSON.stringify(session.state));f.session=new GameSession({storage:f.storage});
 assert.deepEqual(f.session.state,prior);return f.session.run.battle;
}
function settle(f,outcome,isChampion){
 const {session}=f,b=session.run.battle;
 if(b.result==='fled'){settleArenaFlee(session,g=>recoverTownParty(data,g));return {unlocked:[],reward:null};}
 if(b.result==='lose'){session.rollbackRun(g=>recoverTownParty(data,g));return {unlocked:[],reward:null};}
 if(b.result!=='win'){session.rollbackRun(g=>recoverTownParty(data,g));return {unlocked:[],reward:null,diagnosticAbort:true};}
 session.endBattle((g,run)=>{finishBattle(data,g,run.battle);recordMonsterDefeats(g,run.battle.enemies);});
 assert(session.save());f.session=new GameSession({storage:f.storage});assert.equal(f.session.run.battlesDone,1);assert.equal(f.session.run.battle,null);
 let unlocked=[],reward=null;
 if(isChampion)reward=settleChampionVictory(data,f.session);
 else f.session.leaveDungeon((g,r)=>{const before=structuredClone(g);unlocked=settleJobArenaVictory(data,g,r);newlyAvailableArenaTiers(g,before);recoverTownParty(data,g);});
 return {unlocked,reward};
}
function attempt(f,t,seed,accuracy=1,mode='standard',isChampion=false){
 const before=structuredClone(inventory(f.session.game)),b=start(f,t,seed,isChampion),g=f.session.game;
 let m,uses={},verified={};
 globalThis.__championMemo=true;
 try{
  if(mode==='escape'){
   let q=0;for(let ticks=0;!b.result&&q<20&&ticks++<250;){
    const turn=nextTurn(data,g,b);if(!turn)break;if(!prepareQuizAction(data,g,b))continue;
    const a=actionOptions(data,g,b,b.turn.i);assert(a.flee.rate>0);
    setPending(b,{type:'flee'},{wordId:f.words[q%f.words.length].id});resolvePending(data,g,b,true);q++;
   }m={outcome:b.result??'timeout',questions:q};
  }else m=runBattle(data,g,b,seed,accuracy,mode,{maxQuestions:240,priorityDiagnostic:{guardOnVisibleWarning:true},onAction:a=>{if(a.skillId&&!a.blocked){const key=a.slot+':'+a.skillId;uses[key]=(uses[key]??0)+1;if(a.verifiedExecution)verified[key]=(verified[key]??0)+1;}}});
 }finally{globalThis.__championMemo=false;}
 const outcome=b.result??'timeout',status=settle(f,outcome,isChampion),after=structuredClone(inventory(f.session.game));assert.equal(f.session.run,null);
 if(outcome!=='win')assert.deepEqual(after,before,'arena rollback retained resources and gates');
 else if(!isChampion){for(const k of ['gold','materials','gear','xp','ap','lv'])assert.deepEqual(after[k],before[k],k+' no arena reward');}
 console.log(JSON.stringify({type:'arena',source:f.source,tier:t.id,rank:t.rank,mode,accuracy,seed,outcome,questions:m.questions,itemsUsed:m.itemsUsed??null,blocked:m.blocked??null,endingHp:m.hpRemainingPct??null,endingMp:m.mpRemainingPct??null,acceptedSkillActions:uses,verifiedAdvancedActions:verified,acquired:status.unlocked,championReward:status.reward,jobCount:availableJobs(data,f.session.game).length,before,after,diagnosticAbort:status.diagnosticAbort??false}));
 return {outcome,status};
}
function transfer(f,job,index,tier){
 const g=f.session.game,gearIds=x=>[...x.storage.gear,...x.party.flatMap(p=>Object.values(p.equip).filter(Boolean))].map(v=>v.uid).sort(),beforeIds=gearIds(g),before=structuredClone(inventory(g)),m0=g.party[index],ap0=m0.ap,oldJob=m0.job;
 const fee=jobChangeFee(data,m0,job);assert.equal(fee,0);
 assert.equal(changeJobAndRecommend(data,g,index,job),0);const m=g.party[index];assert.equal(m.job,job);assert.equal(g.gold,before.gold);assert.deepEqual(g.storage.materials,before.materials);assert(equipmentWeight(data,m).ok);
 // Use real learned/slot/AP contract. Explicit own-job loadout probe, retain all learned
 // inherited skills; choose own attacks/support first until capacity, then upgrade.
 unequipAllSkills(data,g,m);
 const list=jobSkills(data,m.job,m).sort((a,b)=>Number(a.isFinal)-Number(b.isFinal)||Number(a.kind==='passive')-Number(b.kind==='passive')||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let pass=0;pass<10;pass++){const n=m.learned.length;for(const s of list)if(!learnBlock(data,m,s))learnSkill(data,m,s.id);if(n===m.learned.length)break;}
 for(const s of list)if(!equipBlock(data,m,s))equipSkill(data,m,s.id);
 for(let pass=0;pass<10;pass++){const ap=m.ap;for(const s of list.filter(s=>m.loadout.actions.includes(s.id)||m.loadout.passives.includes(s.id)))if(!upgradeSkillBlock(data,m,s))upgradeSkill(data,m,s.id);if(ap===m.ap)break;}
 assert(m.ap>=0&&m.ap<=ap0);
 const cap=capacity(data,m),used=usedCapacity(data,m);assert(used.actions<=cap.actions&&used.passives<=cap.passives);
 const after=inventory(g);assert.deepEqual(after.lv,before.lv);assert.deepEqual(after.xp,before.xp);
 const allGear=g=>[...g.storage.gear,...g.party.flatMap(p=>Object.values(p.equip).filter(Boolean))].map(x=>x.uid).sort();
 // Original equipped plus returned storage IDs must all remain; no fabricated gear.
 assert.equal(new Set(allGear(g)).size,allGear(g).length);assert.deepEqual(allGear(g),beforeIds);
 console.log(JSON.stringify({type:'transfer',source:f.source,tier:tier.id,index,oldJob,job,apBefore:ap0,apAfter:m.ap,fee,learned:m.learned.filter(id=>id.startsWith('V2-'+job+'-')),loadout:m.loadout,weight:equipmentWeight(data,m),capacity:cap,used,gear:Object.fromEntries(Object.entries(m.equip).map(([k,v])=>[k,v?.uid??null])),storageGearDiff:after.gear.length-before.gear.length}));
 assert(f.session.save());return m;
}
function route(f,node,seed,variant='gate'){
 const g=f.session.game,stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
 assert(g.worldJourney.stones.includes(stone.id));assert(g.worldJourney.seen.includes(node.key));
 const quote=quoteAdventureEffectsV4(g,adventureContextV4(data,g,node.id),[]);
 startRun(data,f.session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,adventureSelection:[],adventureQuote:quote});
 let outcome='incomplete',battles=0,questions=0;const cost=emptyCost(),acceptedSkillActions={};
 for(let step=0;f.session.run&&step<node.battles*6+20;step++){
  flushPendingLoot(data,f.session);const r=f.session.run;
  if(r.state==='cleared'){returnToTown(data,f.session);outcome='clear';break;}
  if(r.state==='return_point'){continueRun(f.session);continue;}
  if(r.state==='bounty_choice'){chooseWorldBounty(data,f.session,'skip',r.bountyEncounter.instanceId);continue;}
  if(!r.battle){useInterBattleItems(data,f.session.game,'standard',cost,maxHp);startNextBattle(data,f.session);if(!f.session.run?.battle)continue;}
  const b=f.session.run.battle;globalThis.__championMemo=true;let m;try{m=runBattle(data,f.session.game,b,seedFor(seed,battles),1,'standard',{maxQuestions:240,priorityDiagnostic:{guardOnVisibleWarning:true},onAction:a=>{if(a.skillId&&!a.blocked){const k=a.slot+':'+a.skillId;acceptedSkillActions[k]=(acceptedSkillActions[k]??0)+1;}}});}finally{globalThis.__championMemo=false;}
  battles++;questions+=m.questions;if(m.outcome==='timeout'){outcome='timeout';f.session.rollbackRun(g=>recoverTownParty(data,g));break;}
  afterBattle(data,f.session);if(b.result!=='win'){outcome=b.result;break;}
 }
 console.log(JSON.stringify({type:variant==='gate'?'gateRoute':'roleRoute',variant,source:f.source,site:node.id,seed,outcome,battles,questions,acceptedSkillActions,level:f.session.game.party[0].lv,gold:f.session.game.gold,clears:f.session.game.cleared[node.id]??0}));
 return outcome==='clear';
}
const jobs=['paladin','spellblade','summoner','puppeteer','sage'],actor=[1,5,5,1,5];
for(const t of JOB_ARENA_TIERS){
 const c=firstFor(t);
 if(!c&&t.rank!==5)continue;
 const f=load(c??latest);console.log(JSON.stringify({type:'lineage',source:f.source,rank:t.rank,gate:arenaGateStatus(f.session.game,t.id),initialJobs:f.session.game.party.map(m=>m.job),gold:f.session.game.gold}));
 // Re-earn every preceding tier from this checkpoint, never transfer unlock flags.
 let ok=true;
 for(const p of JOB_ARENA_TIERS.slice(0,t.rank)){
  if(!inheritanceCanChallenge(f.session.game,p.id)&&p.rank===5){
    // Only frontier source discovered and accessible in this actual lineage.
    // Earn discovery by clearing source then designated destination.
    const target=data.worldRoutes.nodes.find(n=>n.id===p.gateSiteId);
    let accessible=f.session.game.worldJourney.seen.includes(target.key);
    for(let k=0;k<3&&!accessible;k++){
     const source=data.worldRoutes.nodes.find(n=>f.session.game.worldJourney.seen.includes(n.key)&&n.exits?.some(e=>e.to===target.key)&&discoveryCandidates(data,f.session.game,n,{bossDefeated:true}).some(x=>x.target?.key===target.key&&x.conditions));
     if(!source)break;
     if(!route(f,source,seedFor('earned-gate-route',source.id,k)))break;
     accessible=f.session.game.worldJourney.seen.includes(target.key);
    }
    if(accessible)route(f,target,seedFor('earned-gate-route',target.id,0));
   }
   if(!inheritanceCanChallenge(f.session.game,p.id)){console.log(JSON.stringify({type:'unavailable',source:f.source,tier:p.id,gate:arenaGateStatus(f.session.game,p.id),reason:'native admission still unavailable'}));ok=false;break;}
  if(t.rank===1&&p.rank===1){attempt(f,p,seedFor('earned-escape',p.id),1,'escape');}
  let won=false;
  for(let k=0;k<3;k++){const r=attempt(f,p,seedFor('earned-arena',t.rank,p.rank,k),1);if(r.outcome==='win'){assert.equal(r.status.unlocked.length,p.jobs.length);won=true;break;}}
  if(!won){ok=false;break;}
 }
 if(!ok)continue;
 // Repeat victory rewards only once under same actual native sequence, and compare
 // an earned-role substitution on separately cloned pre/post-transfer states.
 const beforeTransfer=structuredClone(f.session.game);
 const repeatSeed=seedFor('earned-repeat',t.id);
 const repeat=attempt(f,t,repeatSeed,1);if(repeat.outcome==='win')assert.equal(repeat.status.unlocked.length,0);
 f.session.startNew(beforeTransfer); // isolated alternative from exact post-first-victory earned state
 transfer(f,jobs[t.rank-1],actor[t.rank-1],t);
 const postTransfer=structuredClone(f.session.game);
 attempt(f,t,repeatSeed,1); // same seed and actual remaining resources
 // Additional earned champion attempt at the same rank when gate permits it.
 const champion=CHAMPION_TIERS[t.rank-1];if(championCanChallenge(data,f.session.game,champion.id)){
  const r=attempt(f,champion,seedFor('earned-champion',t.rank),1,'standard',true);
  if(r.outcome==='win'){const again=attempt(f,champion,seedFor('earned-champion',t.rank),1,'standard',true);if(again.outcome==='win')assert.equal(again.status.reward,null);}
 }
 if(t.rank===5){
  const candidate=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===6&&beforeTransfer.worldJourney.seen.includes(n.key)&&beforeTransfer.worldJourney.stones.includes(data.worldRoutes.stones.find(s=>s.region===(n.region??1))?.id)).sort((a,b)=>Number(Boolean(beforeTransfer.cleared[a.id]))-Number(Boolean(beforeTransfer.cleared[b.id]))||a.level-b.level||a.id.localeCompare(b.id))[0];
  if(candidate)for(const [variant,sample] of [['base',beforeTransfer],['earned-new-job',postTransfer]]){f.session.startNew(structuredClone(sample));route(f,candidate,seedFor('earned-role-route',candidate.id),variant);}
 }
}
