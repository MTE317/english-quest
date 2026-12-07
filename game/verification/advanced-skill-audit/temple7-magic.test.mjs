import test from 'node:test';
import assert from 'node:assert/strict';
import {data,fixture,teach,act} from './temple7-magic.mjs';
import {actionOptions,makeEnemy,nextTurn,skillMp} from '../../js/battle.js';
import {maxHp} from '../../js/character.js';
import {effectiveSkill} from '../../js/growth.js';

const choice=(c,id)=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);
test('単独放出は保存済みの印を選んで消費し、旧世代の先頭固定は維持する',()=>{
 const damages={};
 for(const generation of [0,1])for(const index of [0,1,2]){
  const c=fixture('alchemist',{level:31,star:4,count:2,weak:['thunder'],resist:['fire']});
  c.member.combatRulesGeneration=generation;c.b.combatRulesGeneration=generation;
  for(const id of ['alchemist_A01','alchemist_A02'])teach(c,id);
  act(c,'alchemist_A01',{element:'fire'});act(c,'alchemist_A01',{element:'thunder'});
  c.b=JSON.parse(JSON.stringify(c.b));
  assert.deepEqual(choice(c,'alchemist_A02').natureChoices.map(x=>x.index),generation?[0,1]:[]);
  const mp=c.member.mp,hp=c.b.enemies[1].hp,clock=c.b.actionClock;
  const result=act(c,'alchemist_A02',{target:1,resourceIndex:index,seed:829});
  if(generation&&index===2){
   assert.match(result.blocked,/印/);assert.equal(c.member.mp,mp);assert.equal(c.b.actionClock,clock);
   assert.deepEqual(c.b.allies[0].reagents.map(x=>x.element),['fire','thunder']);
  }else{
   damages[generation+':'+index]=hp-c.b.enemies[1].hp;
   assert.equal(mp-c.member.mp,9);
   assert.deepEqual(c.b.allies[0].reagents.map(x=>x.element),generation&&index===1?[]:['thunder']);
  }
 }
 assert.ok(damages['1:1']>damages['1:0']);
 assert.equal(damages['0:0'],damages['0:1']);
});

test('期限ぎりぎりの印・遺物とエネルギー0の遺物を変更しても手番を浪費しない',()=>{
 for(const job of ['alchemist','archaeologist']){
  const c=fixture(job,{level:31,star:4}),al=job==='alchemist';
  const prep=job+(al?'_A01':'_A02'),change=job+(al?'_A08':'_A06');
  teach(c,prep);teach(c,change);act(c,prep,{element:al?'fire':'attack'});
  assert.equal(act(c,change,{element:al?'thunder':undefined}).blocked,undefined);
  const mp=c.member.mp,clock=c.b.actionClock;
  assert.match(choice(c,change).reason,/行動/);
  assert.match(act(c,change,{element:al?'ice':undefined}).blocked,/行動/);
  assert.equal(c.member.mp,mp);assert.equal(c.b.actionClock,clock);
  if(!al){
   act(c,prep,{element:'attack'});c.b.allies[0].relic.energy=0;
   assert.match(act(c,change).blocked,/遺物/);
  }
 }
});

test('鑑定での同名軽減は最強一件。期限の違い、再読込と旧世代を検証',()=>{
 const sample=(generation,levels)=>{
  const c=fixture('archaeologist',{level:31,star:4,count:2,seed:221});
  c.b.combatRulesGeneration=generation;
  const e=makeEnemy(data,'map5_null_azravel',{lv:31,eliteId:'elite'});
  e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.basic);c.b.enemies[0]=e;
  const enemyAction=()=>{
   for(const m of c.game.party)m.hp=maxHp(data,m);
   const total=()=>c.game.party.reduce((sum,m)=>sum+m.hp,0);
   const hp=total();c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];c.b.rng=221;
   nextTurn(data,c.game,c.b);return hp-total();
  };
  const cast=(actor,level)=>{
   const copy={...c,member:c.game.party[actor]};
   teach(copy,'archaeologist_A01');teach(copy,'archaeologist_A05',level);
   act(copy,'archaeologist_A01',{actor});act(copy,'archaeologist_A05',{actor});
  };
  levels.forEach((level,i)=>cast(i,level));
  if(levels.length===2)e.civicDebuffs[0].remaining=1;
  c.b=JSON.parse(JSON.stringify(c.b));
  return [enemyAction(),enemyAction(),enemyAction()];
 };
 const strong=sample(1,[3])[0],weak=sample(1,[1])[0],raw=sample(1,[])[0];
 assert.equal(sample(1,[3,3,3,3,3,3])[0],strong);
 assert.ok(sample(0,[3,3,3,3,3,3])[0]<sample(0,[3])[0]);
 assert.deepEqual(sample(1,[3,1]),[strong,weak,raw]);
 assert.deepEqual(sample(1,[1,3]),[strong,strong,raw]);
});

test('連鎖噴出と遺物は現行の数値だけ変更し装備済み技能レベルは保存する',()=>{
 for(const generation of [0,1]){
  const c=fixture('alchemist',{level:31,star:4});
  c.b.combatRulesGeneration=generation;
  teach(c,'alchemist_A09',3);
  const sk=data.skills.get('alchemist_A09');
  assert.equal(effectiveSkill(data,c.member,sk,{generation}).effect.rules.trio.chainBasePower,generation?1.85:undefined);
  assert.equal(skillMp(data,c.member,sk,{battle:c.b,actor:0}),generation?12:18);
  assert.equal(JSON.parse(JSON.stringify(c.member)).skillLevels.alchemist_A09,3);
 }
});
