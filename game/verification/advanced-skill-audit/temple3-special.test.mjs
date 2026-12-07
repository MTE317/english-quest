import test from 'node:test';
import assert from 'node:assert/strict';
import { data, fixture, teach, act, rangedSupport } from './temple3-special.mjs';
import { actionOptions, skillMp } from '../../js/battle.js';
import { effectiveSkill } from '../../js/growth.js';

test('撒き菱と影刃は現行世代のMPだけを下げ、撒き菱のDEXとLv別範囲を維持する',()=>{
 const n=fixture('ninja',{count:8});
 for(const id of ['ninja_A06','ninja_A08'])teach(n,id);
 const spike=data.skills.get('ninja_A06'),blade=data.skills.get('ninja_A08');
 assert.equal(effectiveSkill(data,n.member,spike,{generation:0}).effect.base,'phys');
 assert.deepEqual([1,2,3].map(level=>effectiveSkill(data,n.member,spike,{level}).effect.target_limit),[2,3,8]);
 assert.equal(effectiveSkill(data,n.member,spike).effect.base,'dex');
 assert.equal(effectiveSkill(data,n.member,spike).effect.m,.75);
 assert.equal(skillMp(data,n.member,spike),5);
 assert.equal(skillMp(data,n.member,blade),10);
 assert.equal(effectiveSkill(data,n.member,blade,{generation:0}).mp,12);
});

test('霜縛はSPDに効き、弱体無効・氷無効を破らず、束縛そのものは敵を止めない',()=>{
 const {spd,bind}=rangedSupport(64);
 const results=Object.fromEntries(spd.map(row=>[row.condition,row]));
 assert.ok(results.neutral.slow>results['weaken-resist'].slow);
 assert.ok(results['weaken-resist'].slow>0);
 assert.ok(results.neutral.moved>0);
 assert.equal(results['weaken-immune'].slow,0);
 assert.equal(results['ice-immune'].landed,0);
 assert.equal(results['ice-immune'].slow,0);
 assert.equal(results['bind-immune'].bind,0);
 assert.ok(results['bind-immune'].slow>0);
 assert.ok(Object.values(bind).every(x=>x.present>0&&x.actionStops===0&&x.nameChanges===0));
});

function option(c,id){return actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);}
function blocked(c,id,regex,extra={}){
 const available=c.member.mp;
 const action=act(c,id,extra);
 assert.match(action.blocked,regex);
 assert.equal(c.member.mp,available);
 assert.equal(c.b.turn.i,0);
 assert.equal(c.b.pending,null);
}

test('分身不足、攻撃魔法なし、任意分身消費の不整合は手番もMPも失わない',()=>{
 const n=fixture('ninja');
 for(const skill of ['ninja_A01','ninja_A02','ninja_A08','ninja_A09'])teach(n,skill);
 assert.match(option(n,'ninja_A02').reason,/分身/);
 blocked(n,'ninja_A02',/分身/);
 blocked(n,'ninja_A09',/分身/);
 blocked(n,'ninja_A08',/分身/,{consumeClone:true});
 const before=n.enemies[0].hp;
 act(n,'ninja_A08'); assert.ok(n.enemies[0].hp<before);
 act(n,'ninja_A01');
 assert.match(option(n,'ninja_A09').reason,/攻撃魔法/);
 blocked(n,'ninja_A09',/攻撃魔法/);
});

test('使い魔なし・同型・期限間際の切り替えは手番もMPも失わない',()=>{
 const w=fixture('witch');
 for(const skill of ['witch_A02','witch_A05','witch_A07','witch_A09'])teach(w,skill);
 for(const id of ['witch_A05','witch_A07','witch_A09']){
  assert.match(option(w,id).reason,/使い魔/);
  blocked(w,id,/使い魔/,{element:'mischief'});
 }
 act(w,'witch_A02',{element:'pursuit'});
 assert.equal(w.b.allies[0].familiar.mode,'pursuit');
 blocked(w,'witch_A05',/異なる/,{element:'pursuit'});
 w.b.allies[0].familiar.remaining=1;
 assert.match(option(w,'witch_A05').reason,/行動/);
 blocked(w,'witch_A05',/行動/,{element:'mischief'});
 assert.equal(w.b.allies[0].familiar.mode,'pursuit');
});
