import { supplyJobMaterials } from '../verification/job-material-fixture.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { canEquip, makeGear, maxHp, maxMp } from '../js/character.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { changeJob, equipSkill, learnSkill, learnedSkillLevel, skillMaxLevel, upgradeSkill } from '../js/growth.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data=await loadLiveData();
function fixture({id,weapon='greatsword',hit=false,skill=false,maximum=false}={}){
 const game=createNewGame(data,defaultPartySpecs(data)),m=game.party[0];
 game.unlockedJobs.push('berserker');game.gold=30000;m.equip={};
 supplyJobMaterials(data,game,0,'berserker');
 changeJob(data,game,0,'berserker');m.lv=35;m.ap=3000;
 const candidates=[...data.equipment.values()].filter(e=>e.kind===weapon&&e.star===3);
 const gear=candidates.map(e=>makeGear(game,e.id,{rarity:'common'})).find(x=>canEquip(data,m,'weapon',x).ok);
 assert.ok(gear);
 m.equip.weapon=gear;
 m.loadout={actions:[],passives:[],ultimate:null};
 if(id){
  learnSkill(data,m,id);equipSkill(data,m,id);
  const skill=data.skills.get(id),level=maximum?skillMaxLevel(skill):1;
  for(let n=1;n<level;n++)upgradeSkill(data,m,id);
  assert.equal(learnedSkillLevel(m,skill),level);
 }
 const attackSkill='V2-berserker-A01';
 if(skill){learnSkill(data,m,attackSkill);equipSkill(data,m,attackSkill);}
 m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 const enemy={...makeEnemy(data,'slime'),hp:8000,maxHp:8000,evasion:0,def:80,str:70,magicRate:0,sureHit:true,skillProfile:undefined};
 if(hit)game.party.slice(1).forEach(x=>x.hp=0);
 const b=createBattle(data,game,{enemies:[enemy],seed:2027});
 b.queue=[...(hit?[{side:'enemy',i:0}]:[]),{side:'ally',i:0},{side:'ally',i:0}];
 assert.deepEqual(nextTurn(data,game,b),{side:'ally',i:0});
 const selected=()=>{
  if(skill)b.rng=0; // 低命中の猛斧は命中時のダメージを比較する
  const before=b.enemies[0].hp;
  if(skill)assert.equal(actionOptions(data,game,b,0).skills.find(o=>o.skill.id===attackSkill).reason,'');
  setPending(b,skill?{type:'skill',skillId:attackSkill,target:0}:{type:'attack',target:0},{answerIndex:0});
  assert.equal(resolvePending(data,game,b,true).blocked,undefined);
  return before-b.enemies[0].hp;
 };
 return {game,m,b,selected};
}

test('両手武器の心得が自発の単発攻撃に適用され、片手武器には適用されない',()=>{
 const two=fixture(), twoPassive=fixture({id:'V2-berserker-P03'});
 const one=fixture({weapon:'dagger'}), onePassive=fixture({weapon:'dagger',id:'V2-berserker-P03'});
 const hit=two.selected();
 assert.ok(hit>0);
 const boosted=twoPassive.selected();
 assert.ok(boosted>hit);
 assert.ok(fixture({id:'V2-berserker-P03',maximum:true}).selected()>boosted);
 assert.equal(onePassive.selected(),one.selected());
});

test('傷を恐れぬ者は実際に被弾した後の最初の武器攻撃にだけ効く',()=>{
 const control=fixture({hit:true}),subject=fixture({hit:true,id:'V2-berserker-P04'});
 assert.ok(subject.m.hp<maxHp(data,subject.m));
 assert.ok(subject.b.allies[0].hitWeaponNext>0);
 assert.ok(subject.selected()>control.selected());
 assert.equal(subject.b.allies[0].hitWeaponNext,undefined);
 for(const row of [subject,control]) assert.deepEqual(nextTurn(data,row.game,row.b),{side:'ally',i:0});
 assert.equal(subject.selected(),control.selected());
 const untouched=fixture({id:'V2-berserker-P04'});
 assert.equal(untouched.selected(),fixture().selected());
});

test('武器スキルでも自発攻撃として両手武器・被弾後の効果を評価する',()=>{
 for(const [id,hit] of [['V2-berserker-P03',false],['V2-berserker-P04',true]]){
  const base=fixture({skill:true,hit});
  const subject=fixture({id,skill:true,hit});
  const damage=base.selected();
  assert.ok(damage>0);
  assert.ok(subject.selected()>damage);
 }
});
