import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { changeJob, effectiveSkill, equipSkill, learnSkill, upgradeSkill } from '../js/growth.js';
import { maxMp } from '../js/character.js';
import { describeSkillForUI } from '../js/skill-effects.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data=await loadLiveData();
function fixture(){
 const g=createNewGame(data,defaultPartySpecs(data));g.unlockedJobs.push('cook');g.gold=30000;
 supplyJobMaterials(data,g,0,'cook');
 const m=g.party[0]; m.equip={};changeJob(data,g,0,'cook');m.lv=35;m.ap=3000;
 const b=createBattle(data,g,{enemies:[makeEnemy(data,'slime')],seed:123});
 const add=(suffix,lv)=>{
   const id='V2-cook-'+suffix;
   learnSkill(data,m,id);
   for(let n=1;n<lv;n++)upgradeSkill(data,m,id);
   equipSkill(data,m,id);
   return id;
 };
 const use=(id)=>{
   m.mp=maxMp(data,m);b.queue=[{side:'ally',i:0}];
   assert.deepEqual(nextTurn(data,g,b),{side:'ally',i:0});
   const entry=actionOptions(data,g,b,0).skills.find(x=>x.skill.id===id);
   assert.equal(entry.reason,'');
   setPending(b,{type:'skill',skillId:id,target:0}, {answerIndex:0});
   assert.equal(resolvePending(data,g,b,true).blocked,undefined);
 };
 return {b,m,add,use};
}
test('料理の延長表記は、Lv2～4で小数ではなく実際に延長された行動数を示す',()=>{
 for(const lv of [1,2,3,4,5]){
   const {b,m,add,use}=fixture(),meal=add('A03',1),extend=add('A06',lv);
   use(meal);
   const before=b.allies[1].masterEffects[meal].remaining;
   use(extend);
   const actual=b.allies[1].masterEffects[meal].remaining-before;
   assert.equal(actual,lv===5?3:2);
   assert.match(describeSkillForUI(data,effectiveSkill(data,m,data.skills.get(extend))),new RegExp('通常'+actual+'行動'));
 }
});
test('長期戦への備えの新Lv1～3は、料理の実際の持続時間と初巡速度ペナルティを正しく表示する',()=>{
 for(const [lv,extension,penalty] of [[1,2,30],[2,2,24],[3,3,21]]){
   const {b,m,add,use}=fixture(),meal=add('A03',1),passive=add('P06',lv);
   use(meal);
   assert.equal(b.allies[1].masterEffects[meal].remaining,5+extension);
   const text=describeSkillForUI(data,effectiveSkill(data,m,data.skills.get(passive)));
   assert.match(text,new RegExp('単独で'+extension+'行動'));
   assert.match(text,new RegExp(penalty+'%下がる'));
   assert.match(text,/合算後に端数を切り捨て/);
 }
});
