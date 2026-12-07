import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAuditData } from './audit-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { canEquip, maxHp, maxMp, makeGear } from '../../js/character.js';
import { changeJob,effectiveSkill,equipSkill } from '../../js/growth.js';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../../js/battle.js';

const data=loadAuditData();
function fixture(job, ids, enemy='goblin', generation=1){
 const g=createNewGame(data,defaultPartySpecs(data));g.facilities.temple=5;g.gold=100000;
 changeJob(data,g,0,job);const m=g.party[0];
 m.lv=24;m.combatRulesGeneration=generation;
 const kind={hexer:'tome',spellblade:'katana',executioner:'axe',pirate:'sword'}[job];
 const def=[...data.equipment.values()].find(d=>d.slot==='weapon'&&d.kind===kind&&d.star===3&&!d.unique&&canEquip(data,m,'weapon',{id:d.id}).ok);
 m.equip.weapon=makeGear(g,def.id);m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 for(const id of ids){m.learned.push(id);equipSkill(data,m,id);}
 const enemies=[enemy,'goblin'].map(id=>Object.assign(makeEnemy(data,id,{lv:14}),{hp:10000,maxHp:10000}));
 const b=createBattle(data,g,{enemies,seed:9,ruleSnapshot:{combatRulesGeneration:generation}});
 b.round=3;return {g,m,b};
}
function act(c,id,target=0,element){
 c.b.turn={side:'ally',i:0,bleedProcessed:true};c.b.queue=[{side:'ally',i:1}];
 setPending(c.b,{type:'skill',skillId:id,target,element},{wordId:'test'});
 return resolvePending(data,c.g,c.b,true);
}
function enemyTurn(c,seed){
 c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];c.b.rng=seed>>>0;
 const names=[];nextTurn(data,c.g,c.b,{onEnemyAction:(_,name)=>names.push(name)});return names;
}
test('新規の静呪印は発動後に2行動残る。通常敵・ボス化比較とも付与率は変えない',()=>{
 for(const boss of [false,true]){
  const counts=[0,0];
  for(let seed=1;seed<=48;seed++) for(const [idx,modernMark] of [false,true].entries()){
   const c=fixture('hexer',['hexer_A06'],'fire_lizard',1);
   Object.assign(c.b.enemies[0],{boss,statusAffinity:{silence:'○'}});
   assert.equal(act(c,'hexer_A06').blocked,undefined);
   if(!modernMark)delete c.b.enemies[0].curseMarks[0].statusCountFutureActions;
   c.b=JSON.parse(JSON.stringify(c.b));
   enemyTurn(c,Math.imul(seed,0x9e3779b1));
   const state=c.b.enemies[0].statuses.silence;
   if(!state)continue;
   counts[idx]++;
   assert.equal(state.turns,modernMark?2:1);
  }
  assert.ok(counts[1]>0);
  assert.equal(counts[0],counts[1]);
 }
});
test('縛呪印は物理支援で消費せず、旗のない旧印は旧挙動のまま',()=>{
 for(const oldMark of [false,true]){
  const c=fixture('hexer',['hexer_A05'],'map1_carabus');
  c.b.enemies[0].skillProfile.skills=c.b.enemies[0].skillProfile.skills.filter(x=>x.kind==='cover');
  assert.equal(act(c,'hexer_A05').blocked,undefined);
  if(oldMark)delete c.b.enemies[0].curseMarks[0].physicalAttackOnly;
  c.b=JSON.parse(JSON.stringify(c.b));const mark=c.b.enemies[0].curseMarks[0];
  assert.equal(mark.uses,2);
  assert.ok(enemyTurn(c,9).some(x=>x.includes('かばい')));
  assert.equal(c.b.enemies[0].curseMarks[0].uses,oldMark?1:2);
 }
});
test('武器準備・印解放を確定する直前でも、できない行動は手番を保持',()=>{
 for(const [job,id] of [['spellblade','spellblade_A06'],['spellblade','spellblade_A07'],['hexer','hexer_A07'],['executioner','executioner_A03'],['executioner','executioner_A07']]){
  const c=fixture(job,[id]);
  assert.ok(actionOptions(data,c.g,c.b,0).skills.find(x=>x.skill.id===id).reason);
  const mp=c.m.mp;assert.ok(act(c,id).blocked,id);assert.equal(c.m.mp,mp);assert.equal(c.b.turn.i,0);
 }
 const c=fixture('executioner',['executioner_A03','executioner_A01']);
 c.b.enemies[0].hp=0;
 assert.match(act(c,'executioner_A03').blocked,/生存/);
 const p=fixture('pirate',['pirate_A05']);
 const sk=data.skills.get('pirate_A05'),now=effectiveSkill(data,p.m,sk,{level:3,generation:1});
 const old=effectiveSkill(data,p.m,sk,{level:3,generation:0});
 assert.deepEqual([now.effect.m,now.effect.defign,now.mp],[1.32,.55,5]);
 assert.notEqual(old.effect.m,now.effect.m);
});
