// Replay Orion from synthetic natural campaign snapshots. Nothing is added to the release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

import { equipAltarDefense, equipAltarThunder, orionTacticalAction } from './altar-defensive-loadout.mjs';
const data=await loadLiveData();
const files=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const count=Number(process.argv.find(arg=>arg.startsWith('--samples='))?.slice(10)??16);
assert(files.length>0&&Number.isInteger(count)&&count>0,'give inputs and a positive --samples');
const variants={live:{},shieldAuto:{shield:true},shieldGuard:{shield:true,guard:true},
 basicThree:{target:3},basicTwo:{target:2}, basicTwoP90:{target:2,basicMul:.9},
 basicTwoShield:{target:2,shield:true,guard:true},basicTwoSweep90:{target:2,sweepMul:.9},
 basicOne:{target:1},basicTwoStr90:{target:2,strMul:.9},thunderLine:{thunder:true},thunderLineTwo:{thunder:true,target:2}};
const only=process.argv.find(x=>x.startsWith('--variants='))?.slice(11).split(',')??Object.keys(variants);
assert(only.every(id=>id in variants));
const outcome=[];
function play(state,variant,seed){
 const g=structuredClone(state.game), fight=structuredClone(state.battle);
 const boss=fight.enemies.find(e=>e.monsterId==='map4_canopy_orion');
 assert(boss);
 const shieldApplied=variant.shield&&equipAltarDefense(data,g);
 const thunderApplied=variant.thunder&&equipAltarThunder(data,g);
 if(variant.strMul)boss.str=Math.round(boss.str*variant.strMul);
 if(variant.target)boss.skillProfile.skills=boss.skillProfile.skills.map(s=>{
  if(s.basic&&s.kind==='attack')return {...s,targets:variant.target,power:s.power*(variant.basicMul??1)};
  if((s.id==='sweep'||s.id.endsWith('_sweep'))&&variant.sweepMul)return {...s,power:s.power*variant.sweepMul};
  return s;
 });
 fight.rng=seed>>>0;
 const answers=seededRng(seed^0x1e64c297);
 let asked=0,ticks=0;
 while(!fight.result&&asked<300&&ticks++<1500){
  if(!nextTurn(data,g,fight))break;
  if(!prepareQuizAction(data,g,fight))continue;
  const options=actionOptions(data,g,fight,fight.turn.i);
  const j=fight.enemies.indexOf(boss);
  const action=orionTacticalAction(fight,options,j,{guard:variant.guard})
   ?? chooseAction(data,g,fight,options);
  setPending(fight,action,{wordId:'synthetic-answer'});
  resolvePending(data,g,fight,answers()<.8);
  asked++;
 }
 return {outcome:fight.result??'censored',rounds:fight.round,questions:asked,bossHp:boss.hp,shieldApplied,thunderApplied};
}
const seen=new Set();
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=batch.results.altarCounter?.runs??[];
 runs.forEach((run,i)=>{
  const seed=batch.seedStart+i;
  assert(!seen.has(seed),'duplicate seed '+seed);
  seen.add(seed);
  const state=run.bossStates?.find(x=>x.site==='map4_firmament_altar'&&x.floor===3);
  if(!state){outcome.push({seed,notReached:true});return;}
  for(const name of only){
   const variant=variants[name];
   const results=Array.from({length:count},(_,i)=>play(state,variant,Math.imul(i+1,0x9e3779b1)^seed));
   const mean=k=>+(results.reduce((s,r)=>s+r[k],0)/count).toFixed(2);
   outcome.push({seed,battleNumber:state.battleNumber,level:state.game.party[0].lv,name,samples:count,
    wins:results.filter(r=>r.outcome==='win').length, losses:results.filter(r=>r.outcome==='lose').length,
    shieldApplied:results.some(r=>r.shieldApplied), thunderApplied:results.some(r=>r.thunderApplied), meanRounds:mean('rounds'), meanQuestions:mean('questions'),meanBossHpLeft:mean('bossHp')});
  }
 });
}
assert(seen.size,'no altarCounter inputs');
console.log(JSON.stringify(outcome,null,2));
