import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { changeJob,equipSkill,learnSkill } from '../js/growth.js';
import { maxMp } from '../js/character.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data=await loadLiveData();
function setup({immune=[],seed=41}={}){
 const g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0];
 g.unlockedJobs.push('archaeologist');g.gold=30000;m.equip={};
 supplyJobMaterials(data,g,0,'archaeologist');
 changeJob(data,g,0,'archaeologist');m.lv=35;m.ap=500;
 const enemy={...makeEnemy(data,'slime'),immune};
 const b=createBattle(data,g,{enemies:[enemy],seed});
 const use=(suffix,params={})=>{
   const id='V2-archaeologist-'+suffix;learnSkill(data,m,id);equipSkill(data,m,id);
   m.mp=maxMp(data,m);b.queue=[{side:'ally',i:0}];
   assert.deepEqual(nextTurn(data,g,b),{side:'ally',i:0});
   const entry=actionOptions(data,g,b,0).skills.find(x=>x.skill.id===id);
   assert.equal(entry.reason,'');
   setPending(b,{type:'skill',skillId:id,target:0,...params},{answerIndex:0});
   assert.equal(resolvePending(data,g,b,true).blocked,undefined);
 };
 return {g,b,enemy,use};
}
test('現地鑑定と精密鑑定は情報だけを開示し、弱体化したと表示しない',()=>{
 const {g,b,enemy,use}=setup(); const before=structuredClone(enemy.debuffs);
 use('A01');use('A02');
 assert.equal(g.catalog.affinities[enemy.monsterId].industryElements,true);
 assert.deepEqual(enemy.debuffs,before);
 assert(b.log.some(line=>line.includes('弱点：')));
 assert(b.log.some(line=>line.includes('異常耐性：')));
 assert(!b.log.includes('敵の力が弱まった'));
});
test('耐性の解明は実際の付与結果と同じ表示を返す',()=>{
 let succeeded=false;
 for(const seed of [41,2027,930217]){
  const {b,enemy,use}=setup({seed});use('A01');use('A08',{element:'slash'});
  const applied=enemy.industryResists?.['slash:0'];
  assert(b.log.some(line=>line.includes(applied?'斬撃耐性が下がった':'斬撃耐性が下がらなかった')));
  if(applied){
   assert.deepEqual(applied,{element:'slash',rate:.2,remaining:5,roundThrough:b.round+4});
   succeeded=true;
  }
 }
 assert(succeeded,'positive fixture witnesses a real resistance change');
 const {b,enemy,use}=setup({immune:['slash']});
 use('A01');use('A08',{element:'slash'});
 assert(!enemy.industryResists?.['slash:0']);
 assert(b.log.some(line=>line.includes('斬撃耐性が下がらなかった')));
});
