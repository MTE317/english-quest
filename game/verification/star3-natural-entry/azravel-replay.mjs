// Replay Azravel from synthetic natural campaign snapshots. Nothing is added to the release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { useItemOutsideBattle, useIncense, incenseBuffs } from '../../js/dungeon.js';
import { commonBlock, equipBlock, equipSkill, learnBlock, learnCommon, learnSkill, learnedSkillLevel, unequipSkill, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';
import { maxHp, maxMp } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';
import { chooseAction } from '../../../sim/balance.mjs';

const data=await loadLiveData();
const files=process.argv.slice(2).filter(arg=>!arg.startsWith('--'));
const count=Number(process.argv.find(arg=>arg.startsWith('--samples='))?.slice(10)??16);
assert(files.length>0&&Number.isInteger(count)&&count>0,'give inputs and a positive --samples');
const variants={live:{},items:{items:true},common:{common:true},ward:{ward:true},
 prep:{items:true,common:true,ward:true},fire:{fire:true},firePrep:{fire:true,items:true,common:true,ward:true},
 firePrepBasicTwo:{fire:true,items:true,common:true,ward:true,target:2},basicTwo:{target:2},
 prepBasicTwo:{items:true,common:true,ward:true,target:2},prepBasicTwoMag90:{items:true,common:true,ward:true,target:2,mag:.9}};
const only=process.argv.find(x=>x.startsWith('--variants='))?.slice(11).split(',')??Object.keys(variants);
assert(only.every(id=>id in variants));
const outcome=[];
function play(state,variant,seed){
 const g=structuredClone(state.game), fight=structuredClone(state.battle);
 const boss=fight.enemies.find(e=>e.monsterId==='map5_null_azravel');
 assert(boss);
 const consumptions={};
 const wardId=variant.ward&&['resist_dark_2','resist_dark_1'].find(id=>g.items[id]);
 if(wardId){
  const run={}, session={run,game:g,updateRun: callback=>callback(run,g)};
  useIncense(data,session,wardId);
  // Use the selected ward in place of any already active elemental ward.
  fight.incenseBuffs=Object.fromEntries(Object.entries(fight.incenseBuffs??{}).filter(([key])=>!key.startsWith('eres:')));
  Object.assign(fight.incenseBuffs,incenseBuffs(run));
  consumptions[wardId]=1;
 }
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
 let fireEnabled=false;
 if(variant.fire)for(const m of g.party.filter(x=>x.job==='black_mage')){
  const before=m.ap;
  for(const id of ['black_mage_A01','black_mage_A07']){
   const skill=data.skills.get(id);
   if(!learnBlock(data,m,skill))learnSkill(data,m,id);
   if(m.learned.includes(id))while(learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
   if(id==='black_mage_A07'&&m.loadout.actions.includes('black_mage_A09'))unequipSkill(data,g,m,'black_mage_A09');
   if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
  }
  apSpent+=before-m.ap;
  fireEnabled ||= m.loadout.actions.includes('black_mage_A07');
 }
 if(variant.items)for(const [i,m] of g.party.entries()){
  if(m.hp<=0&&g.items.revive_salts)use('revive_salts',i);
  for(const id of ['hi_potion','potion'])while(m.hp>0&&m.hp<maxHp(data,m)*.9&&g.items[id])use(id,i);
  for(const id of ['hi_ether','ether'])while(m.hp>0&&m.mp<maxMp(data,m)*.75&&g.items[id])use(id,i);
 }
 if(variant.mag)boss.mag=Math.round(boss.mag*variant.mag);
 if(variant.target)boss.skillProfile.skills=boss.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:variant.target}:s);
 fight.rng=seed>>>0;
 const answers=seededRng(seed^0x1e64c297);
 let asked=0,ticks=0,fireOrders=0;
 while(!fight.result&&asked<300&&ticks++<1500){
  if(!nextTurn(data,g,fight))break;
  if(!prepareQuizAction(data,g,fight))continue;
  const options=actionOptions(data,g,fight,fight.turn.i);
  const action=chooseAction(data,g,fight,options);
  if(action.skillId==='black_mage_A07')fireOrders++;
  setPending(fight,action,{wordId:'synthetic-answer'});
  resolvePending(data,g,fight,answers()<.8);
  asked++;
 }
 return {outcome:fight.result??'censored',rounds:fight.round,questions:asked,bossHp:boss.hp,consumptions,commonLearned,apSpent,fireEnabled,fireOrders};
}
const seen=new Set();
for(const file of files){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 const runs=Object.values(batch.results).flatMap(c=>c.runs);
 runs.forEach((run,i)=>{
  const seed=batch.seedStart+i;
  assert(!seen.has(seed),'duplicate seed '+seed);
  seen.add(seed);
  const state=run.bossStates?.find(x=>x.site==='map5_sector_zero'&&x.floor===10);
  if(!state){outcome.push({seed,notReached:true});return;}
  for(const name of only){
   const variant=variants[name];
   const results=Array.from({length:count},(_,i)=>play(state,variant,Math.imul(i+1,0x9e3779b1)^seed));
   const mean=k=>+(results.reduce((s,r)=>s+r[k],0)/count).toFixed(2);
   outcome.push({seed,battleNumber:state.battleNumber,level:state.game.party[0].lv,name,samples:count,
    wins:results.filter(r=>r.outcome==='win').length, losses:results.filter(r=>r.outcome==='lose').length,
    consumptions:results[0].consumptions, commonLearned:results[0].commonLearned, apSpent:results[0].apSpent, fireEnabled:results[0].fireEnabled, meanFireOrders:mean('fireOrders'), meanRounds:mean('rounds'), meanQuestions:mean('questions'),meanBossHpLeft:mean('bossHp')});
  }
 });
}
assert(seen.size,'no campaign inputs');
console.log(JSON.stringify(outcome,null,2));
