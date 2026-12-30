import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBattle, makeEnemy, nextTurn, prepareQuizAction, resolvePending, setPending } from '../js/battle.js';
import { makeGear, maxHp, maxMp } from '../js/character.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { changeJob, equipSkill, learnSkill } from '../js/growth.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const rules=await loadLiveData();
const without=new Map(rules.skills), step='V2-samurai-A07';
const original=without.get(step);
const neutral={...original.effect,rules:{...original.effect.rules}};
delete neutral.rules.next_accuracy;
without.set(step,{...original,effect:neutral});
function play({neutralStep=false,talent=false,seed=2027,evasion=0,seq=['A01','A02','A08','A08']}={}){
 const data=neutralStep?{...rules,skills:without}:rules;
 const game=createNewGame(data,defaultPartySpecs(data)),m=game.party[0];
 game.unlockedJobs.push('samurai');game.gold=30000;m.equip={};
 supplyJobMaterials(data,game,0,'samurai');
 changeJob(data,game,0,'samurai');m.lv=35;m.ap=1000;
 m.equip.weapon=makeGear(game,[...data.equipment.values()].find(e=>e.kind==='katana'&&e.star===3).id);
 m.loadout={actions:[],passives:[],ultimate:null};
 for(const key of new Set([...seq.filter(x=>x!=='attack'),...(talent?['P01']:[])])){
  const id='V2-samurai-'+key; learnSkill(data,m,id);equipSkill(data,m,id);
 }
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const b=createBattle(data,game,{enemies:[{...makeEnemy(data,'slime'),hp:8000,maxHp:8000,evasion,def:80}],seed});
 b.queue=seq.map(()=>({side:'ally',i:0}));
 const hits=[];
 for(const s of seq){
  assert.deepEqual(nextTurn(data,game,b),{side:'ally',i:0});
  assert.equal(prepareQuizAction(data,game,b),true);
  const before=b.enemies[0].hp;
  setPending(b,s==='attack'?{type:'attack',target:0}:{type:'skill',skillId:'V2-samurai-'+s,target:0},{answerIndex:0});
  assert.equal(resolvePending(data,game,b,true).blocked,undefined);
  hits.push({damage:before-b.enemies[0].hp,queued:Boolean(b.allies[0].masterEffects['V2-samurai-P01'])});
 }
 return hits;
}

test('構えの転機は構えを切り替えた次の直接攻撃に一度だけ効く',()=>{
 for(const attack of ['A08','attack']){
  const seq=['A01','A02',attack,attack];
  const before=play({seq,seed:1}),after=play({seq,seed:1,talent:true});
  assert.equal(after[1].queued,true);
  assert.ok(after[2].damage>before[2].damage);
  assert.equal(after[2].queued,false);
  assert.equal(after[3].damage,before[3].damage);
 }
});

test('踏み込みの命中加算は発動後の武器技能に使われる',()=>{
 let control=0,stepping=0;
 for(let seed=1;seed<=160;seed++){
  const old=play({seq:['A07','A08'],seed,evasion:.65,neutralStep:true}),next=play({seq:['A07','A08'],seed,evasion:.65});
  if(old.at(-1).damage>0)control++;
  if(next.at(-1).damage>0)stepping++;
 }
 assert.ok(control>0&&control<160);
 assert.ok(stepping>control);
});
