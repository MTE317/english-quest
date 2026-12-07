import test from 'node:test';
import assert from 'node:assert/strict';
import {data,fixture,use} from './temple6-physical.mjs';
import {effectiveSkill,equipSkill,learnSkill,upgradeSkill} from '../../js/growth.js';
import {actionOptions} from '../../js/battle.js';
import {makeGear,maxHp} from '../../js/character.js';

function learn(c,id,rank=1){
 for(const p of data.skills.get(id).effect.prerequisites??[])if(!c.member.learned.includes(p.id))learn(c,p.id,p.level);
 if(!c.member.learned.includes(id))learnSkill(data,c.member,id);
 for(let l=c.member.skillLevels?.[id]??1;l<rank;l++)upgradeSkill(data,c.member,id);
 equipSkill(data,c.member,id);
}
function opt(c,id){return actionOptions(data,c.game,c.battle,0).skills.find(s=>s.skill.id===id);}
function expectNoopBlocked(c,id,re,target){
 const was=[c.member.mp,c.member.ultimateGauge,c.member.hp];
 const r=use(c,id,{target});
 assert.match(r.blocked,re);
 assert.deepEqual([c.member.mp,c.member.ultimateGauge,c.member.hp],was);
 assert.equal(c.battle.turn?.i,0);
 assert.equal(c.battle.pending,null);
}
test('修験者の空回復・空治療は手番を失わず、治せる場合は実行できる',()=>{
 const c=fixture('ascetic');c.member.ap=60;
 learn(c,'ascetic_A01');learn(c,'ascetic_A05',2);
 assert.match(opt(c,'ascetic_A01').reason,/回復/);
 expectNoopBlocked(c,'ascetic_A01',/回復/);
 assert.match(opt(c,'ascetic_A05').reason,/治|異常/);
 expectNoopBlocked(c,'ascetic_A05',/治|異常/);
 c.member.hp-=100;
 assert.equal(opt(c,'ascetic_A01').reason,'');
 const hp=c.member.hp;use(c,'ascetic_A01');assert.ok(c.member.hp>hp);
 c.battle.allies[0].statuses.curse={turns:3};
 assert.match(opt(c,'ascetic_A05').reason,/治|異常/);
 c.battle.allies[0].statuses.toxic={turns:3};
 assert.equal(opt(c,'ascetic_A05').reason,'');
 use(c,'ascetic_A05');assert.equal(c.battle.allies[0].statuses.toxic,undefined);
 assert.ok(c.battle.allies[0].statuses.curse);
});

test('満HPでも装備の過剰回復障壁が働く時は調息が使える',()=>{
 const c=fixture('ascetic'); c.member.ap=20;
 learn(c,'ascetic_A01');c.member.equip.weapon.affixes.OVERHEAL_SHIELD=60;
 c.member.hp=maxHp(data,c.member);
 assert.equal(opt(c,'ascetic_A01').reason,'');
 use(c,'ascetic_A01');
 assert.ok(c.battle.allies[0].buffs.barrier?.[0]>0);
 c.battle.allies[0].statuses.curse={turns:3};
 c.member.hp-=100;
 assert.match(opt(c,'ascetic_A01').reason,/回復/);
 expectNoopBlocked(c,'ascetic_A01',/回復/);
});

test('死んだ標的の追跡札・継ぎ直しを拒否し、他の対象は選べる',()=>{
 const c=fixture('bounty_hunter',{count:3});c.member.ap=80;
 learn(c,'bounty_hunter_A01');learn(c,'bounty_hunter_A06');
 use(c,'bounty_hunter_A01',{target:0});c.battle.enemies[1].hp=0;
 for(const id of ['bounty_hunter_A01','bounty_hunter_A06']){
  assert.match(opt(c,id).targetReasons[1],/敵|対象/);
  assert.equal(opt(c,id).targetReasons[2],'');
  expectNoopBlocked(c,id,/敵|対象/,1);
 }
 use(c,'bounty_hunter_A06',{target:2});assert.equal(c.battle.allies[0].mark.target,2);
});

test('装着した武器技がない射線固定は不可、一時的な資源不足は準備を禁止しない',()=>{
 const c=fixture('bounty_hunter',{count:2});c.member.ap=80;
 learn(c,'bounty_hunter_A05');
 use(c,'bounty_hunter_A01',{target:0});
 // Prerequisite learned, but not equipped for the first probe.
 c.member.loadout.actions=c.member.loadout.actions.filter(id=>id!=='bounty_hunter_A02');
 assert.match(opt(c,'bounty_hunter_A05').reason,/武器|技能/);
 expectNoopBlocked(c,'bounty_hunter_A05',/武器|技能/);
 c.member.equip.weapon=null;
 assert.match(opt(c,'bounty_hunter_A05').reason,/武器|技能/);
 c.member.equip.weapon=makeGear(c.game,'bow_t9');
 equipSkill(data,c.member,'bounty_hunter_A02');
 assert.equal(opt(c,'bounty_hunter_A05').reason,'');
 use(c,'bounty_hunter_A05');
 assert.ok(c.battle.allies[0].masterEffects.bounty_hunter_A05);
 use(c,null);
 assert.ok(c.battle.allies[0].masterEffects.bounty_hunter_A05,'通常攻撃では射線固定を消費しない');
 use(c,'bounty_hunter_A02');
 assert.equal(c.battle.allies[0].masterEffects.bounty_hunter_A05,undefined);
 c.member.equip.weapon=makeGear(c.game,'sword_t5');
 use(c,'bounty_hunter_A01');
 assert.match(opt(c,'bounty_hunter_A05').reason,/武器|技能/);
});

test('追跡調整は新世代だけ、継ぎ直しは追跡を生成せず上限まで持ち越す',()=>{
 for (const legacy of [false,true]) for(const have of [0,1,3]){
  const c=fixture('bounty_hunter',{count:2,legacy});c.member.ap=90;
  learn(c,'bounty_hunter_A01');learn(c,'bounty_hunter_A06',3);learn(c,'bounty_hunter_P01');
  const s=id=>effectiveSkill(data,c.member,data.skills.get(id),{generation:legacy?0:1});
  assert.equal(s('bounty_hunter_A01').mp,legacy?3:2);
  assert.equal(s('bounty_hunter_A02').effect.rules.own_mark_damage,legacy?.10:.24);
  use(c,'bounty_hunter_A01',{target:0});c.battle.allies[0].pursuit=have;
  use(c,'bounty_hunter_A06',{target:1});
  assert.equal(c.battle.allies[0].mark.target,1);
  assert.equal(c.battle.allies[0].pursuit,Math.min(have,legacy?2:3));
 }
});
