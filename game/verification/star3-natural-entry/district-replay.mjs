// Single-battle trials using synthetic states obtained from actual natural-run attempts.
// These are not full campaigns: no encounter reward, town, or save is applied.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

const data=await loadLiveData();
const files=process.argv.slice(2).filter(x=>!x.startsWith('--'));
const samples=Number(process.argv.find(x=>x.startsWith('--samples='))?.slice(10)??24);
assert(files.length&&Number.isInteger(samples)&&samples>0);
const cases={
 live:{}, fullVitals:{full:true}, basicOne:{targets:1}, basicTwo:{targets:2},
 mag85:{power:.85}, mag85BasicTwo:{power:.85,targets:2},
 fullBasicTwo:{full:true,targets:2},
};
function play(state,option,seed) {
 const game=structuredClone(state.game), b=structuredClone(state.battle);
 const enemy=b.enemies.find(e=>e.monsterId==='map3_city_neris');
 assert(enemy);
 const answer=seededRng(seed^0x1e64c297);
 b.rng=seed>>>0;
 if(option.full)for(const m of game.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);}
 if(option.targets)enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:option.targets}:s);
 if(option.power)enemy.mag=Math.round(enemy.mag*option.power);
 let asked=0,ticks=0;
 while(!b.result&&asked<300&&ticks++<1500){
  if(!nextTurn(data,game,b))break;
  if(!prepareQuizAction(data,game,b))continue;
  const action=chooseAction(data,game,b,actionOptions(data,game,b,b.turn.i));
  setPending(b,action,{wordId:'synthetic-answer'});
  resolvePending(data,game,b,answer()<.8);
  asked++;
 }
 return {outcome:b.result??'censored',questions:asked,rounds:b.round,hpLeft:enemy.hp,
  survivors:game.party.filter(m=>m.hp>0).length};
}
const result=[];
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=batch.results.supplyOnly?.runs??[];
 runs.forEach((r,i)=>{
  const sourceSeed=batch.seedStart+i;
  const state=r.bossStates?.find(x=>x.floor===6);
  if(!state){result.push({sourceSeed,noSnapshot:true});return;}
  for(const [name,change] of Object.entries(cases)){
   const rows=Array.from({length:samples},(_,i)=>play(state,change,Math.imul(i+1,0x9e3779b1)^sourceSeed));
   const mean=k=>+(rows.reduce((n,x)=>n+x[k],0)/samples).toFixed(2);
   result.push({sourceSeed,battleNumber:state.battleNumber,level:state.game.party.map(m=>m.lv),name,samples,
    wins:rows.filter(r=>r.outcome==='win').length,censored:rows.filter(r=>r.outcome==='censored').length,
    meanQuestions:mean('questions'),meanRounds:mean('rounds'),meanBossHpLeft:mean('hpLeft'),meanSurvivors:mean('survivors')});
  }
 });
}
console.log(JSON.stringify(result,null,2));
