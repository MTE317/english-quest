import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../js/battle.js';
import {changeJob,learnSkill,equipSkill} from '../js/growth.js';
import {maxHp,maxMp} from '../js/character.js';
import {allyEffectEntries} from '../js/ui/battle-view.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
test('current legendary jobs show their live V2 resource/history, not retired mechanics',()=>{
 const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
 g.unlockedJobs=data.jobs.map(j=>j.id);
 for(const [i,job,skill] of [[0,'sage','V2-sage-A01'],[1,'saint',null],[2,'overlord','V2-overlord-A09'],[3,'overlord','V2-overlord-A09']]){
   const m=g.party[i],original=m.job;m.equip={};m.lv=30;m.ap=1000;changeJob(data,g,i,job);
   if(skill){learnSkill(data,m,skill);equipSkill(data,m,skill);}
   if(i===3)changeJob(data,g,i,original); // inherited formation-based attack
   m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 const b=createBattle(data,g,{enemies:[{...makeEnemy(data,'goblin',{lv:1}),hp:100000,maxHp:100000,evasion:0}],seed:29});
 b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
 setPending(b,{type:'skill',skillId:'V2-sage-A01',target:0,element:'fire'},{answerIndex:0});
 assert.ok(!resolvePending(data,g,b,true).blocked);
 const names=i=>allyEffectEntries(data,g,b,i).flatMap(([,entries])=>entries.map(e=>e.label));
 // Historical state that can still exist in old save/test fixtures is not a
 // live resource for the refreshed skills.
 Object.assign(b.allies[0],{sageMemory:{element:'ice',level:3}});
 b.allies[1].saintMiracles=2;
 b.allies[2].overlordHaki=3;
 assert.ok(names(0).includes('直前の自発攻撃魔法：炎'));
 assert.ok(!names(0).some(x=>x.startsWith('術式記憶')));
 assert.ok(!names(1).some(x=>x.startsWith('奇跡 ')));
 for(const i of [2,3]){
   assert.ok(names(i).includes('味方の攻撃回数 1/5'),names(i).join(','));
   assert.ok(!names(i).some(x=>x.startsWith('覇気 ')));
 }
 const before=JSON.stringify(b);names(0);names(1);names(2);assert.equal(JSON.stringify(b),before);
});
