// Paired seeds, same default party and live encounter/quiz/settlement paths.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {installIntroEquipmentTrial} from '../../js/intro-equipment-trial.js';
import {MemoryStorage,seededRng,readJson} from '../../tests/helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,returnItems,chooseWorldExit,chooseWorldBounty} from '../../js/dungeon.js';
import {actionOptions,nextTurn,prepareQuizAction,resolvePending,setPending} from '../../js/battle.js';
import {equipRecommended,gearDef,maxHp,maxMp,canEquip,SLOTS} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnAndEquipSkill,learnBlock} from '../../js/growth.js';
import {chooseAction} from '../../../sim/balance.mjs';

const data=await loadLiveData();
installIntroEquipmentTrial(data,{...readJson('intro_equipment_trial.json'),enabled:true});
const count=Number(process.argv[2]??32);
const rates=[.65,.8,.95].filter(rate=>!process.argv.includes('--80-only')||rate===.8);
const policies=['direct','town'].filter(policy=>!process.argv.includes('--town-only')||policy==='town');
assert(Number.isSafeInteger(count)&&count>=1);
const GRASS='map1_grassland',WELL='map1_well',GRAM='map1_well_keeper';
const ids=m=>Object.fromEntries(Object.entries(m.equip).map(([slot,g])=>[slot,g?.uid??null]));
function session(mode){
  data.introEquipmentTrial.enabled=mode==='new';
  data.balance.equipment_weight.enabled=mode==='weight';
  const s=new GameSession({storage:new MemoryStorage()});
  s.startNew(createNewGame(data,defaultPartySpecs(data)));
  for(const m of s.game.party){
    const skill=jobSkills(data,m.job,m).find(s=>s.id.includes('-A')&&!s.isFinal&&!learnBlock(data,m,s));
    if(skill)learnAndEquipSkill(data,m,skill.id);
  }
  return s;
}
function start(s,id,seed){startRun(data,s,{dungeonId:id,stoneId:'00',quizState:{asked:0},seed});}
function fight(s,answer,rate,battleSeed){
  // Hold the per-location encounter seed equal even after changed affix roll eligibility.
  s.run.rng=battleSeed>>>0;
  startNextBattle(data,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
  const b=s.run.battle;assert(b);
  const boss=b.enemies.some(e=>e.monsterId===GRAM);
  const setup={ids:b.enemies.map(e=>e.monsterId),levels:b.enemies.map(e=>e.lv),tactics:b.enemies.map(e=>e.skillProfile?.version??0)};
  const arrival=boss?{
    hp:s.game.party.reduce((sum,m)=>sum+m.hp,0),mp:s.game.party.reduce((sum,m)=>sum+m.mp,0),
    hpMax:s.game.party.reduce((sum,m)=>sum+maxHp(data,m),0),mpMax:s.game.party.reduce((sum,m)=>sum+maxMp(data,m),0),
    living:s.game.party.filter(m=>m.hp>0).length,
  }:null;
  let asked=0,ticks=0;
  while(!b.result&&asked<300&&ticks++<1500){
    if(!nextTurn(data,s.game,b))break;
    if(!prepareQuizAction(data,s.game,b))continue;
    const action=chooseAction(data,s.game,b,actionOptions(data,s.game,b,b.turn.i),{supportAware:true});
    setPending(b,action,{wordId:'equipment-trial'});
    resolvePending(data,s.game,b,answer()<rate);asked++;
  }
  if(!b.result)return {result:'cap',arrival,asked,setup};
  const settled=afterBattle(data,s);
  if(s.run)flushPendingLoot(data,s);
  return {result:settled.result,arrival,asked,setup,loot:settled.loot?.gear?.map(g=>g.id)??[]};
}
function route(mode,policy,seed,rate){
  const s=session(mode);
  const season=['spring','summer','autumn','winter'][(seed>>>0)%4];
  start(s,GRASS,seed);s.run.worldSeason=season;
  const results=[], runRecord={mode,policy,seed,rate};
  const doSection=()=>{
    const here=s.run.dungeonId;
    let n=0;
    while(s.run?.state!=='cleared'){
      const pairSeed=(seed^0x62f00d)^Math.imul((here===GRASS?0:100)+n++,0xcdab);
      const answer=seededRng(pairSeed ^ 0xeafca0);
      const r=fight(s,answer,rate,pairSeed);
      results.push(r);
      if(r.result!=='win')return false;
    }
    return true;
  };
  if(!doSection())return {...runRecord,results};
  chooseWorldExit(data,s,'left',s.run.worldVisit,{commit:true});
  assert.equal(s.run.dungeonId,WELL);
  if(policy==='town'){
    const feather=returnItems(data,s.game,s.run).find(id=>id==='return_feather');assert(feather,'initial return route');
    returnToTown(data,s,feather);
    const before=s.game.party.map(ids), stock=s.game.storage.gear.slice();
    const blocked=stock.reduce((n,g)=>n+Number(s.game.party.some(m=>SLOTS.some(slot=>{
      const result=canEquip(data,m,slot,g);
      return result?.weight?.excess>0;
    }))),0);
    for(const m of s.game.party)equipRecommended(data,s.game,m);
    const acquired=new Set(stock.map(g=>g.uid));
    const equipped=s.game.party.flatMap(m=>Object.values(m.equip).filter(g=>g&&acquired.has(g.uid)).map(g=>gearDef(data,g).slot));
    const trialEquipped=s.game.party.flatMap(m=>Object.values(m.equip).filter(g=>g?.introEquipmentTrial===1));
    runRecord.updates=equipped.length;
    runRecord.weightBlockedCandidates=blocked;
    runRecord.full=s.game.party.filter(m=>equipmentWeight(data,m)?.total===equipmentWeight(data,m)?.cap&&equipmentWeight(data,m)!=null).length;
    runRecord.swaps=s.game.party.reduce((n,m,i)=>n+Number(JSON.stringify(ids(m))!==JSON.stringify(before[i])),0);
    runRecord.items=Object.fromEntries(['weapon','head','body','arm','shield','accessory','cloak'].map(k=>[k,equipped.filter(s=>s===k).length]));
    runRecord.trialItems=trialEquipped.length;
    runRecord.firstUpdate=equipped.length?results.length:null;
    start(s,WELL,seed^0x2acdeb);s.run.worldSeason=season;
  }
  doSection();
  return {...runRecord,results};
}
const runs=[];
for(const rate of rates)for(const policy of policies)for(let i=1;i<=count;i++){
  const seed=Math.imul(i,0x9e3779b9)>>>0;
  for(const mode of ['release','weight','new'])runs.push(route(mode,policy,seed,rate));
}
const avg=a=>a.length?Math.round(a.reduce((n,v)=>n+v,0)/a.length*100)/100:null;
const groups=[];
for(const rate of rates)for(const policy of policies)for(const mode of ['release','weight','new']){
  const cohort=runs.filter(r=>r.rate===rate&&r.policy===policy&&r.mode===mode);
  const attempts=cohort.flatMap(r=>r.results.filter(b=>b.arrival));
  const upgrades=cohort.map(r=>r.firstUpdate).filter(x=>x!=null);
  const fields=['hp','hpMax','mp','mpMax','living'];
  const equipped=cohort.map(r=>r.updates).filter(x=>x!=null);
  groups.push({rate,policy,mode,starts:cohort.length,reached:attempts.length,wins:attempts.filter(b=>b.result==='win').length,
    losses:attempts.filter(b=>b.result==='lose').length,notReached:cohort.length-attempts.length,
    updates:upgrades.length,firstUpdate:avg(upgrades),pieces:avg(equipped),
    gearTypes:Object.fromEntries(['weapon','head','body','arm','shield','accessory','cloak'].map(id=>[id,avg(cohort.filter(r=>r.items).map(r=>r.items[id]))])),
    totalQuestions:avg(cohort.map(r=>r.results.reduce((sum,b)=>sum+b.asked,0))),
    bossState:Object.fromEntries(fields.map(f=>[f,avg(attempts.map(b=>b.arrival[f]))])),
    weightBlockedCandidates:avg(cohort.map(r=>r.weightBlockedCandidates).filter(x=>x!=null)),
    fullyLoaded:avg(cohort.map(r=>r.full).filter(x=>x!=null)),averageNewPieces:avg(cohort.map(r=>r.trialItems).filter(x=>x!=null))});
}
console.log(JSON.stringify({enemy:'same exact engine for each three-mode cohort',groups,...(process.argv.includes('--raw')?{runs}:{})},null,2));
