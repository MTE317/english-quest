// Read-only measurement against current public masters. Never copies gate flags,
// equipment, jobs, or resources between checkpoints. Synthetic test fixtures
// import the helpers directly and are not accepted by the CLI.
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadPublicAdventureData} from '../difficulty-design/live-data.mjs';
import {MemoryStorage} from '../../tests/helpers.js';
import {LearningStore} from '../../js/storage.js';
import {arenaReviewWords} from '../../js/study.js';
import {GameSession} from '../../js/save.js';
import {normalizeSessionGame} from '../../js/game-state.js';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,JOB_ARENA_NAME,INHERITANCE_GATE_VERSION,
  inheritanceCanChallenge,arenaGateStatus,settleJobArenaVictory,newlyAvailableArenaTiers} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,settleChampionVictory,activeArenaTier} from '../../js/arena-champions.js';
import {settleArenaFlee} from '../../js/arena-retreat.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {partyCanAct} from '../../js/character.js';
import {createBattle,makeEnemy,finishBattle,nextTurn,prepareQuizAction,setPending,resolvePending,actionOptions} from '../../js/battle.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {availableJobs} from '../../js/growth.js';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {initializeItemCarry,prepareCarrySelection,validateCarrySelection} from '../../js/item-carry.js';
import {CARRY_PROFILES,profileSelection,purchaseProfile,carryStart,carryRemaining,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {rngFor} from '../../../sim/balance.mjs';

const repo=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
const object=x=>structuredClone(x??{});
function shaFor(ref) {
  assert(typeof ref==='string'&&/^[0-9a-f]{7,40}$/i.test(ref),'explicit hexadecimal baseline SHA required');
  return git('rev-parse','--verify',ref+'^{commit}');
}
export function currentBaseline(ref) {
  const baselineSHA=shaFor(ref), engineSHA=git('rev-parse','HEAD');
  // A later documentation or harness commit is OK; a different production
  // master/engine is not. No dirty production files or untracked masters.
  const delta=spawnSync('git',['-C',repo,'diff','--quiet',baselineSHA,'--','data','game/js']);
  assert.equal(delta.status,0,'engine or public data differs from checkpoint baseline');
  assert.equal(git('status','--porcelain','--','data','game/js'),'','dirty public data or engine');
  return {baselineSHA,engineSHA};
}
function checkpointFiles(paths) {
  return paths.flatMap(path=>statSync(path).isDirectory()
    ?readdirSync(path).filter(f=>f.endsWith('.json')).sort().map(f=>join(path,f)):[path]);
}
export function readEarnedCheckpoint(path,baselineSHA) {
  const raw=readFileSync(path),row=JSON.parse(raw);
  assert.equal(shaFor(row.baselineSHA),baselineSHA,'checkpoint from another baseline: '+basename(path));
  assert.ok(row.game?.fixedEquipmentSchema&&Object.hasOwn(row.game,'magicStoneV1'),'current public equipment/stone schema required');
  assert.ok(Array.isArray(row.game.party)&&row.game.party.length===6&&Array.isArray(row.learning),'invalid earned checkpoint');
  assert.ok(!row.synthetic&&row.source?.kind!=='synthetic','synthetic fixture is not an earned checkpoint');
  assert.ok(Number.isInteger(row.trip)&&row.trip>0,'no completed campaign trip');
  assert.ok(Number(row.totals?.questions)>0,'no actual earned questions');
  const treeEvidence=row.config?.engineTrees;
  if(treeEvidence)for(const path of ['data','game/js'])
    assert.equal(treeEvidence[path],git('rev-parse',baselineSHA+':'+path),'checkpoint engine tree mismatch: '+path);
  const accuracy=row.accuracy??row.config?.accuracy;
  assert.ok(Number.isFinite(accuracy)&&accuracy>0&&accuracy<=1,'campaign accuracy absent');
  return {row,source:{kind:'earned',baselineSHA,file:basename(path),sha256:createHash('sha256').update(raw).digest('hex'),
    trip:row.trip,questions:row.totals.questions,sourceArenaQuestions:row.totals.arenaQuestions??0,
    sourceAccuracy:accuracy,seedTag:row.seedTag??row.config?.seedTag??null,
    campaignConfig:row.config??null}};
}
export function arenaInventory(g) {
  return {gold:g.gold,materials:object(g.storage.materials),
    gear:g.storage.gear.map(x=>structuredClone(x)).sort((a,b)=>String(a.uid).localeCompare(String(b.uid))),
    equipped:g.party.map(m=>object(m.equip)),magicStoneV1:object(g.magicStoneV1),
    items:object(g.items),xp:g.party.map(m=>m.xp),ap:g.party.map(m=>m.ap),lv:g.party.map(m=>m.lv),
    jobs:g.party.map(m=>m.job),learned:g.party.map(m=>object(m.learned)),loadouts:g.party.map(m=>object(m.loadout)),
    unlocked:[...(g.unlockedJobs??[])].sort(),jobClears:object(g.jobArenaClears),championClears:object(g.championArenaClears),
    cleared:object(g.cleared)};
}
export function openArenaFixture(data,lex,checkpoint) {
  const {row,source}=checkpoint;
  const storage=new MemoryStorage();
  for(const [key,value]of row.learning)storage.setItem(key,value);
  const words=arenaReviewWords(lex,new LearningStore(storage));
  const session=new GameSession({storage,now:()=>1700000000000});
  const original=arenaInventory(row.game);
  assert(session.startNew(structuredClone(row.game)));
  normalizeSessionGame(data,session);
  assert(session.save());
  assert.deepEqual(arenaInventory(session.game),original,'checkpoint must already be current; normalization changed assets or progression');
  return {storage,session,words,source:{...source,reviewWords:words.length,levels:session.game.party.map(m=>m.lv)}};
}
const admission=(data,g,t,champion)=>champion?championCanChallenge(data,g,t.id):inheritanceCanChallenge(g,t.id);
const isChampion=t=>CHAMPION_TIERS.includes(t);
function reopen(f,expected) {
  const fresh=new GameSession({storage:f.storage,now:()=>1700000000000});
  assert(!fresh.readOnly,'arena save reopened read-only');
  assert.deepEqual(fresh.state,expected,'arena save/reopen differs');
  f.session=fresh;
}
export function startNativeArena(data,f,t,seed,selection=undefined) {
  const {session,words}=f,champion=isChampion(t);
  assert(!session.readOnly&&!session.run,'town admission only');
  assert(admission(data,session.game,t,champion),'native gate unavailable');
  assert(words.length>0,'no earned vocabulary review pool');
  const before=arenaInventory(session.game);
  const selected=validateCarrySelection(data,session.game.items,selection??prepareCarrySelection(data,session.game.items,null,'arena').selection,'arena');
  assertExpeditionWeight(data,session.game,session.run);recoverTownParty(data,session.game);
  assert(partyCanAct(session.game),'party cannot act');
  const horizonMpBudget=horizonAllowance(data,session.game);
  const pool=words.map(w=>w.id),rng=rngFor(seed^0x931d5a77);
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
  session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,
    ...(champion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION}),
    arenaTier:t.id,label:champion?t.name:JOB_ARENA_NAME+' '+t.name,
    questionPool:pool,stoneId:words[0].stoneId,onHitStackingGeneration:activeOnHitStacking(data),
    ...(horizonMpBudget&&{horizonMpBudget})},(run,game)=>{
      if(game.fixedEquipmentSchema)run.fixedEquipmentSchema=game.fixedEquipmentSchema;
      pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);
      initializeItemCarry(data,game,run,selected,'arena');
    });
  const run=session.run;
  assert.equal(activeArenaTier(run)?.id,t.id);
  assert.equal(run.fixedEquipmentSchema,session.game.fixedEquipmentSchema);
  assert.ok(run.expeditionStoneSnapshot,'current expedition stone snapshot missing');
  assert.deepEqual(arenaInventory(run.snapshot),before);
  carryStart(data,session,selected,'arena');
  const enemies=[makeEnemy(enemyActionDataForRun(data,run),t.enemyId,{lv:t.recommendedLevel,boss:true})];
  applyEnemyConcepts(run,enemies);
  session.setBattle(createBattle(data,session.game,{enemies,seed,canFlee:true,
    healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,
    horizonMpBudget:run.horizonMpBudget??null,expeditionStoneSnapshot:run.expeditionStoneSnapshot??null}));
  assert(session.save());
  reopen(f,JSON.parse(JSON.stringify(session.state)));
  carryStart(data,f.session,selected,'arena');
  return f.session.run.battle;
}
export function settleNativeArena(data,f,t) {
  const {session}=f,b=session.run.battle,before=arenaInventory(session.run.snapshot);
  const champion=isChampion(t),outcome=b.result??'timeout';
  if(outcome!=='win'){
    if(outcome==='fled')settleArenaFlee(session,g=>recoverTownParty(data,g));
    else session.rollbackRun(g=>recoverTownParty(data,g));
    assert.equal(session.run,null);
    assert.deepEqual(arenaInventory(session.game),before,'non-win changed earned assets or gates');
    return {outcome,unlocked:[],reward:null,rollbackVerified:true,diagnosticAbort:!['lose','fled'].includes(outcome)};
  }
  const preSettlement=arenaInventory(session.game);
  const initial=session.run.itemCarry.initial,remaining=carryRemaining(data,session);
  const expectedItems=Object.fromEntries(Object.entries(before.items).flatMap(([id,n])=>{
    const left=n-(initial[id]??0)+(remaining[id]??0);return left>0?[[id,left]]:[];
  }));
  session.endBattle((g,run)=>{finishBattle(data,g,run.battle);recordMonsterDefeats(g,run.battle.enemies,{won:true});});
  assert(session.save());
  reopen(f,JSON.parse(JSON.stringify(session.state)));
  assert.equal(f.session.run.battlesDone,1);assert.equal(f.session.run.battle,null);
  const preReward=arenaInventory(f.session.game);
  for(const key of ['gold','materials','gear','equipped','xp','ap','lv','unlocked','jobClears','championClears','cleared'])
    assert.deepEqual(preReward[key],preSettlement[key],key+' received unintended normal expedition reward');
  let unlocked=[],reward=null;
  if(champion){
    reward=settleChampionVictory(data,f.session);
    const expected=before.championClears[t.id]?null:data.championArenaRewards.get(t.id);
    assert.deepEqual(reward,expected,'champion first/repeat reward mismatch');
  }else f.session.leaveDungeon((game,run)=>{
    const prior=structuredClone(game);
    unlocked=settleJobArenaVictory(data,game,run);newlyAvailableArenaTiers(game,prior);
    recoverTownParty(data,game);
  });
  assert.equal(f.session.run,null);
  const after=arenaInventory(f.session.game);
  for(const key of ['gear','equipped','magicStoneV1','xp','ap','lv','jobs','learned','loadouts','cleared'])
    assert.deepEqual(after[key],preReward[key],key+' changed in arena reward settlement');
  assert.deepEqual(Object.fromEntries(Object.entries(after.items).filter(([,n])=>n>0)),expectedItems,'arena victory lost uncarried stock');
  assert.equal(after.gold,preReward.gold+(reward?.gold??0));
  const mats=object(preReward.materials);
  for(const [id,n]of Object.entries(reward?.materials??{}))mats[id]=(mats[id]??0)+n;
  assert.deepEqual(after.materials,mats);
  if(champion){
    assert.deepEqual(after.unlocked,preReward.unlocked);assert.deepEqual(after.jobClears,preReward.jobClears);
    assert.equal(after.championClears[t.id],1);
  }else{
    assert.deepEqual(unlocked,before.jobClears[t.id]?[]:t.jobs.filter(id=>!before.unlocked.includes(id)));
    assert.equal(after.jobClears[t.id],1);assert.deepEqual(after.championClears,preReward.championClears);
  }
  return {outcome,unlocked,reward,rollbackVerified:false,diagnosticAbort:false};
}
export function measureNativeArena(data,f,t,seed,accuracy,{mode='standard',maxQuestions=240,selection=undefined,carryProfile=null}={}) {
  let provision=null;
  if(carryProfile){
    assert(!selection,'explicit and named arena carry plans conflict');
    // Reject unavailable admission before spending earned gold.
    assert(!f.session.run&&!f.session.readOnly&&admission(data,f.session.game,t,isChampion(t))&&f.words.length,'arena gate unavailable');
    const game=f.session.game;
    provision=purchaseProfile(data,game,profileSelection(data,game,t.rank,carryProfile,'arena'),Math.floor(game.gold*.5),'arena');
    selection=provision.selection;
    assert(f.session.save());
  }
  const before=arenaInventory(f.session.game),b=startNativeArena(data,f,t,seed,selection),g=f.session.game;
  const departure=carryStart(data,f.session,f.session.run.itemCarry.initial,'arena');
  const pool=f.session.run.questionPool;
  let i=0,m,incoming=0,outgoing=0;const skillUses={},verified={},wordIds=new Set();
  function useReviewWord() {
    const id=pool[i++%pool.length];
    wordIds.add(id);
    b.pending.question.wordId=id;
  }
  if(mode==='escape'){
    let correct=0,ticks=0;
    while(!b.result&&i<Math.min(maxQuestions,20)&&ticks++<250){
      const turn=nextTurn(data,g,b);if(!turn)break;if(!prepareQuizAction(data,g,b))continue;
      if(!(actionOptions(data,g,b,b.turn.i).flee?.rate>0))break;
      setPending(b,{type:'flee'},{wordId:pool[0]});useReviewWord();
      const ok=rngFor(seedFor(seed,'escape',i))()<accuracy;correct+=Number(ok);resolvePending(data,g,b,ok);
    }
    m={questions:i,correct,rounds:b.round};
  }else{
    globalThis.__championMemo=true;
    try{m=runBattle(data,g,b,seed,accuracy,mode,{maxQuestions,priorityDiagnostic:{guardOnVisibleWarning:true},
      beforeResolve:useReviewWord,onHit:hit=>{
        if(hit.target?.side==='ally')incoming+=hit.damage??0;
        else if(hit.source?.side==='ally'&&hit.target?.side==='enemy')outgoing+=hit.damage??0;
      },onAction:a=>{
        if(a.skillId&&!a.blocked){const k=a.slot+':'+a.skillId;skillUses[k]=(skillUses[k]??0)+1;if(a.verifiedExecution)verified[k]=(verified[k]??0)+1;}
      }});}finally{globalThis.__championMemo=false;}
  }
  assert.equal(i,m.questions,'every counted answer must belong to earned pool');
  const remaining=carryRemaining(data,f.session);
  const use=m.itemCounts??Object.fromEntries(Object.entries(departure.initial).map(([id,n])=>[id,n-(remaining[id]??0)]));
  const carry=carryAudit(data,departure,remaining,use);
  const status=settleNativeArena(data,f,t);
  const after=arenaInventory(f.session.game);
  return {type:'arena',carry,carryProvision:provision,source:f.source,tier:t.id,kind:isChampion(t)?'champion':'job',rank:t.rank,seed,accuracy,mode,
    questions:m.questions,correct:m.correct,rounds:m.rounds,enemyActions:m.enemyActions??null,
    blocked:m.blocked??null,knockouts:m.endingKnockouts??null,itemsUsed:m.itemsUsed??null,
    hpRemainingPct:m.hpRemainingPct??null,mpRemainingPct:m.mpRemainingPct??null,reviewWordsUsed:wordIds.size,
    hpSpent:m.hpSpent??null,mpSpent:m.mpSpent??null,itemCounts:m.itemCounts??null,
    incoming:mode==='escape'?null:incoming,outgoing:mode==='escape'?null:outgoing,
    acceptedSkillActions:skillUses,verifiedAdvancedActions:verified,jobCount:availableJobs(data,f.session.game).length,
    before,after,...status};
}
function print(row) {console.log(JSON.stringify(row));}
async function main(paths) {
  assert(paths.length>0,'usage: BASE_SHA=<current game commit> node earned-arena.mjs checkpoint.json [dir ...]');
  const baseline=currentBaseline(process.env.BASE_SHA);
  const sources=checkpointFiles(paths).map(path=>readEarnedCheckpoint(path,baseline.baselineSHA)).sort((a,b)=>a.row.trip-b.row.trip||a.source.file.localeCompare(b.source.file));
  assert(sources.length>0,'no current earned checkpoints');
  const {data,catalog}=await loadPublicAdventureData(),lex=catalog.lexicon;
  const accuracies=(process.env.ARENA_ACCURACIES??'1,.9,.8').split(',').map(Number);
  const carryProfile=process.env.ARENA_CARRY_PROFILE??null;
  const maxRank=Number(process.env.ARENA_MAX_RANK??12);assert(Number.isInteger(maxRank)&&maxRank>=1&&maxRank<=12);
  if(carryProfile)assert(Object.hasOwn(CARRY_PROFILES,carryProfile),'invalid arena carry profile');
  const measure=(...args)=>{const opts=args.length===6?args.pop():{};return measureNativeArena(...args,{...opts,carryProfile});};
  const trials=Number(process.env.ARENA_TRIALS??3),retries=Number(process.env.ARENA_RETRIES??3);
  assert(accuracies.every(v=>v>0&&v<=1)&&Number.isInteger(trials)&&trials>=1&&trials<=100&&Number.isInteger(retries)&&retries>=1&&retries<=10);
  const runnerHash=createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url)))
    .update(readFileSync(new URL('../step2-simulation/replay-combat.mjs',import.meta.url)))
    .update(readFileSync(new URL('../star13-readiness/carry-profiles.mjs',import.meta.url))).digest('hex');
  print({type:'manifest',...baseline,runnerHash,mode:'earned-only',carryProfile,maxRank,sources:sources.map(c=>c.source),accuracies,trials,retries,
    caveat:'independent checkpoint replays, not a full campaign; answer correctness seeded within actually earned review pool; no checkpoint writes'});
  for(const target of JOB_ARENA_TIERS.filter(t=>t.rank<=maxRank)){
    const c=sources.find(c=>arenaGateStatus(c.row.game,target.id)?.bossDefeated||arenaGateStatus(c.row.game,target.id)?.cleared);
    if(!c){print({type:'unavailable',kind:'job',tier:target.id,reason:'no source checkpoint earned required site clear'});continue;}
    for(const accuracy of accuracies)for(let trial=0;trial<trials;trial++){
      const f=openArenaFixture(data,lex,c);
      for(const t of JOB_ARENA_TIERS.slice(0,target.rank)){
        if(!admission(data,f.session.game,t,false)||!f.words.length){
          print({type:'unavailable',source:f.source,kind:'job',tier:t.id,target:target.id,accuracy,trial,
            gate:arenaGateStatus(f.session.game,t.id),reason:f.words.length?'actual prerequisite unavailable':'earned review pool empty'});break;
        }
        // Prerequisites are not invented; re-win preceding tiers if checkpoint
        // lacks their earned victories. Already-cleared prerequisites need no replay.
        if(t.id!==target.id&&f.session.game.jobArenaClears?.[t.id])continue;
        if(target.rank===1&&trial===0&&accuracy===accuracies[0])
          print({...measure(data,f,t,seedFor('job-escape',c.source.sha256,t.id),accuracy,{mode:'escape'}),trial,target:target.id});
        let success=false;
        for(let retry=0;retry<retries;retry++){
          const row=measure(data,f,t,seedFor('job',c.source.sha256,target.id,t.id,trial,retry),accuracy);
          print({...row,trial,retry,target:target.id});
          if(row.outcome==='win'){success=true;break;}
        }
        if(!success)break;
        if(t.id===target.id){
          print({...measure(data,f,t,seedFor('job-repeat',c.source.sha256,t.id,trial),accuracy),trial,target:target.id,repeat:true});
        }
      }
    }
  }
  for(const t of CHAMPION_TIERS.filter(t=>t.rank<=maxRank)){
    const c=sources.find(c=>championCanChallenge(data,c.row.game,t.id));
    if(!c){print({type:'unavailable',kind:'champion',tier:t.id,reason:'no source checkpoint earned regional boss clear'});continue;}
    for(const accuracy of accuracies)for(let trial=0;trial<trials;trial++){
      const f=openArenaFixture(data,lex,c);
      if(!f.words.length){print({type:'unavailable',source:f.source,kind:'champion',tier:t.id,reason:'earned review pool empty'});continue;}
      if(t.rank===1&&trial===0&&accuracy===accuracies[0])
        print({...measure(data,f,t,seedFor('champion-escape',c.source.sha256,t.id),accuracy,{mode:'escape'}),trial});
      let success=false;
      for(let retry=0;retry<retries;retry++){
        const row=measure(data,f,t,seedFor('champion',c.source.sha256,t.id,trial,retry),accuracy);
        print({...row,trial,retry});if(row.outcome==='win'){success=true;break;}
      }
      if(success)print({...measure(data,f,t,seedFor('champion-repeat',c.source.sha256,t.id,trial),accuracy),trial,repeat:true});
    }
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));
