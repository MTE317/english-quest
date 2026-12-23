import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionOptions,createBattle,makeEnemy,nextTurn,resolvePending,setPending } from '../js/battle.js';
import { canEquip,makeGear,maxHp,maxMp } from '../js/character.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { changeJob,equipSkill,learnSkill } from '../js/growth.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data=await loadLiveData();
function attack({withPassive,skill=false,atCost=false}){
 const g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0];
 g.unlockedJobs.push('dark_knight');g.gold=30000;m.equip={};
 supplyJobMaterials(data,g,0,'dark_knight');
 changeJob(data,g,0,'dark_knight');m.lv=35;m.ap=500;
 const weapon=[...data.equipment.values()].find(e=>e.kind==='greatsword'&&e.star===3);
 const gear=makeGear(g,weapon.id,{rarity:'common'});
 assert.equal(canEquip(data,m,'weapon',gear).ok,true);
 m.equip.weapon=gear;
 m.loadout={actions:[],passives:[],ultimate:null};
 if(withPassive){const id='V2-dark_knight-P06'; learnSkill(data,m,id);equipSkill(data,m,id);}
 const id='V2-dark_knight-A01';
 if(skill){learnSkill(data,m,id);equipSkill(data,m,id);}
 const max=maxHp(data,m),cost=Math.ceil(max*.05);
 m.hp=atCost?cost:max;
 m.mp=maxMp(data,m);
 const b=createBattle(data,g,{enemies:[{...makeEnemy(data,'slime'),hp:8000,maxHp:8000,evasion:0}],seed:2027});
 b.queue=[{side:'ally',i:0}];assert.deepEqual(nextTurn(data,g,b),{side:'ally',i:0});
 if(skill)assert.equal(actionOptions(data,g,b,0).skills.find(o=>o.skill.id===id).reason,'');
 const before=m.hp;
 setPending(b,{type:skill?'skill':'attack',skillId:skill?id:undefined,target:0},{answerIndex:0});
 assert.equal(resolvePending(data,g,b,true).blocked,undefined);
 return {damage:8000-b.enemies[0].hp,hp:m.hp,paid:before-m.hp,cost,log:b.log};
}
test('闇への献身は通常攻撃・武器技の実行時だけHPを追加で一度払い、同じ乱数でダメージが増える',()=>{
 for(const skill of [false,true]){
  const control=attack({withPassive:false,skill}),pact=attack({withPassive:true,skill});
  assert(control.damage>0);
  assert.equal(pact.paid-control.paid,pact.cost);
  assert(pact.damage>control.damage);
  assert.equal(pact.log.filter(line=>line===`アルスはHPを${pact.cost}支払った`).length,1);
 }
});
test('残りHPが支払い額以下ならHPを0にせず、未払いのダメージ強化もない',()=>{
 const pact=attack({withPassive:true,atCost:true}),control=attack({withPassive:false,atCost:true});
 assert.equal(pact.hp,pact.cost);
 assert.equal(pact.damage,control.damage);
 assert.equal(pact.paid,0);
});
