// Replay Caeloth from synthetic natural campaign snapshots. Nothing is added to the release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

const data=await loadLiveData();
const files=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const count=Number(process.argv.find(arg=>arg.startsWith('--samples='))?.slice(10)??16);
assert(files.length>0&&Number.isInteger(count)&&count>0,'give inputs and a positive --samples');
const variants={live:{},light25:{ward:'light'},wind25:{ward:'wind'},basicThree:{target:3},basicTwo:{target:2},
 lightAndTwo:{ward:'light',target:2}, lightTwoMag85:{ward:'light',target:2,mag:.85},
 lightIfLvPlus3:{ward:'light',lv:3},lightTwoIfLvPlus3:{ward:'light',target:2,lv:3}};
const only=process.argv.find(x=>x.startsWith('--variants='))?.slice(11).split(',')??Object.keys(variants);
assert(only.every(id=>id in variants));
const outcome=[];
function play(state,variant,seed){
 const g=structuredClone(state.game), fight=structuredClone(state.battle);
 const boss=fight.enemies.find(e=>e.monsterId==='map4_canopy_caeloth');
 assert(boss);
 if(variant.mag)boss.mag=Math.round(boss.mag*variant.mag);
 // Deliberately idealized sensitivity; these levels and the missing HP/MP are not earned here.
 if(variant.lv)for(const m of g.party){
  if(m.hp<=0)continue;
  const priorHp=maxHp(data,m), priorMp=maxMp(data,m);
  m.lv+=variant.lv;
  m.hp+=maxHp(data,m)-priorHp;
  m.mp+=maxMp(data,m)-priorMp;
 }
 if(variant.ward)fight.incenseBuffs={...(fight.incenseBuffs??{}),['eres:'+variant.ward]:[.25,9999]};
 if(variant.target)boss.skillProfile.skills=boss.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:variant.target}:s);
 fight.rng=seed>>>0;
 const answers=seededRng(seed^0x1e64c297);
 let asked=0,ticks=0;
 while(!fight.result&&asked<300&&ticks++<1500){
  if(!nextTurn(data,g,fight))break;
  if(!prepareQuizAction(data,g,fight))continue;
  const action=chooseAction(data,g,fight,actionOptions(data,g,fight,fight.turn.i));
  setPending(fight,action,{wordId:'synthetic-answer'});
  resolvePending(data,g,fight,answers()<.8);
  asked++;
 }
 return {outcome:fight.result??'censored',rounds:fight.round,questions:asked,bossHp:boss.hp};
}
const seen=new Set();
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=Object.values(batch.results).flatMap(c=>c.runs);
 runs.forEach((run,i)=>{
  const seed=batch.seedStart+i;
  assert(!seen.has(seed),'duplicate seed '+seed);
  seen.add(seed);
  const state=run.bossStates?.find(x=>x.site==='map4_firmament_altar'&&x.floor===6);
  if(!state){outcome.push({seed,notReached:true});return;}
  for(const name of only){
   const variant=variants[name];
   const results=Array.from({length:count},(_,i)=>play(state,variant,Math.imul(i+1,0x9e3779b1)^seed));
   const mean=k=>+(results.reduce((s,r)=>s+r[k],0)/count).toFixed(2);
   outcome.push({seed,battleNumber:state.battleNumber,level:state.game.party[0].lv,name,samples:count,
    wins:results.filter(r=>r.outcome==='win').length, losses:results.filter(r=>r.outcome==='lose').length,
    meanRounds:mean('rounds'), meanQuestions:mean('questions'),meanBossHpLeft:mean('bossHp')});
  }
 });
}
assert(seen.size,'no campaign inputs');
console.log(JSON.stringify(outcome,null,2));
