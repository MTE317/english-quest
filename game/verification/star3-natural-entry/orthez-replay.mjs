// Replay Orthez from synthetic natural campaign snapshots. Nothing is added to the release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { useItemOutsideBattle } from '../../js/dungeon.js';
import { commonBlock, learnCommon } from '../../js/growth.js';
import { equipAltarDefense } from './altar-defensive-loadout.mjs';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const files=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const count=Number(process.argv.find(arg=>arg.startsWith('--samples='))?.slice(10)??16);
assert(files.length>0&&Number.isInteger(count)&&count>0,'give inputs and a positive --samples');
const variants={live:{},items:{items:true},shield:{shield:true},shieldAndItems:{shield:true,items:true},
 common:{common:true},commonItems:{common:true,items:true},commonTwo:{common:true,target:2},
 basicThree:{target:3},basicTwo:{target:2},basicTwoItems:{target:2,items:true},
 basicTwoShieldItems:{target:2,items:true,shield:true},str90:{str:.9},basicTwoStr90:{target:2,str:.9}};
const only=process.argv.find(x=>x.startsWith('--variants='))?.slice(11).split(',')??Object.keys(variants);
assert(only.every(id=>id in variants));
const outcome=[];
function play(state,variant,seed){
 const g=structuredClone(state.game), fight=structuredClone(state.battle);
 const boss=fight.enemies.find(e=>e.monsterId==='map5_null_orthez');
 assert(boss);
 const shield=Boolean(variant.shield&&equipAltarDefense(data,g));
 const consumptions={};
 let commonLearned=0, apSpent=0;
 if(variant.common)for(const m of g.party){
  const hp=maxHp(data,m),mp=maxMp(data,m),before=m.ap;
  for(const node of data.commonTree)if(!commonBlock(data,m,node)){
   learnCommon(data,m,node.id);
   commonLearned++;
  }
  // Buying these as a town build, then starting this fight with the same absolute
  // HP/MP damage carried from the preceding floors, not an extra free heal.
  if(m.hp>0){m.hp+=maxHp(data,m)-hp;m.mp+=maxMp(data,m)-mp;}
  apSpent+=before-m.ap;
 }
 const use=(id,i)=>{useItemOutsideBattle(data,g,id,i);consumptions[id]=(consumptions[id]??0)+1;};
 if(variant.items)for(const [i,m] of g.party.entries()){
  if(m.hp<=0&&g.items.revive_salts)use('revive_salts',i);
  for(const id of ['hi_potion','potion'])while(m.hp>0&&m.hp<maxHp(data,m)*.9&&g.items[id])use(id,i);
  for(const id of ['hi_ether','ether'])while(m.hp>0&&m.mp<maxMp(data,m)*.75&&g.items[id])use(id,i);
 }
 if(variant.str)boss.str=Math.round(boss.str*variant.str);
 if(variant.target)boss.skillProfile.skills=boss.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:variant.target}:s);
 fight.rng=seed>>>0;
 const answers=seededRng(seed^0x1e64c297);
 let asked=0,ticks=0,guards=0;
 while(!fight.result&&asked<300&&ticks++<1500){
  if(!nextTurn(data,g,fight))break;
  if(!prepareQuizAction(data,g,fight))continue;
  const options=actionOptions(data,g,fight,fight.turn.i);
  const guard=shield&&boss.hp>0&&fight.queue.some(t=>t.side==='enemy'&&fight.enemies[t.i]===boss)
   &&!fight.partyBuffs.pcut?.[0]&&options.skills.some(o=>o.skill.id==='knight_A10'&&!o.reason);
  const action=guard?{type:'skill',skillId:'knight_A10',target:fight.turn.i}:chooseAction(data,g,fight,options);
  if(guard)guards++;
  setPending(fight,action,{wordId:'synthetic-answer'});
  resolvePending(data,g,fight,answers()<.8);
  asked++;
 }
 return {outcome:fight.result??'censored',rounds:fight.round,questions:asked,bossHp:boss.hp,guards,shield,consumptions,commonLearned,apSpent};
}
const seen=new Set();
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=Object.values(batch.results).flatMap(c=>c.runs);
 runs.forEach((run,i)=>{
  const seed=batch.seedStart+i;
  assert(!seen.has(seed),'duplicate seed '+seed);
  seen.add(seed);
  const state=run.bossStates?.find(x=>x.site==='map5_sector_zero'&&x.floor===5);
  if(!state){outcome.push({seed,notReached:true});return;}
  for(const name of only){
   const variant=variants[name];
   const results=Array.from({length:count},(_,i)=>play(state,variant,Math.imul(i+1,0x9e3779b1)^seed));
   const mean=k=>+(results.reduce((s,r)=>s+r[k],0)/count).toFixed(2);
   outcome.push({seed,battleNumber:state.battleNumber,level:state.game.party[0].lv,name,samples:count,
    wins:results.filter(r=>r.outcome==='win').length, losses:results.filter(r=>r.outcome==='lose').length,
    shieldPossible:results[0].shield, consumptions:results[0].consumptions, commonLearned:results[0].commonLearned, apSpent:results[0].apSpent, meanGuardOrders:mean('guards'), meanRounds:mean('rounds'), meanQuestions:mean('questions'),meanBossHpLeft:mean('bossHp')});
  }
 });
}
assert(seen.size,'no campaign inputs');
console.log(JSON.stringify(outcome,null,2));
