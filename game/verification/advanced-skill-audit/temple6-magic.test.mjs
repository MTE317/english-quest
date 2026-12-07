import test from 'node:test';
import assert from 'node:assert/strict';
import {data,fixture,teach,act} from './temple6-magic.mjs';
import {actionOptions,skillMp} from '../../js/battle.js';
import {effectiveSkill} from '../../js/growth.js';

const option=(c,id)=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);
function blocked(c,id,regexp,opts={}) {
 const mp=c.member.mp, clock=c.b.actionClock;
 const result=act(c,id,opts);
 assert.match(result.blocked,regexp);
 assert.equal(c.b.turn.i,0);
 assert.equal(c.b.actionClock,clock);
 assert.equal(c.member.mp,mp);
 assert.equal(c.b.pending,null);
}

test('亡霊は魂・残り指示を要求し、戦闘を再開しても回数消費が保持される',()=>{
 const c=fixture('necromancer');
 for(const id of ['necromancer_A01','necromancer_A02','necromancer_A06','necromancer_A07','necromancer_A08'])teach(c,id);
 for(const id of ['necromancer_A02','necromancer_A07','necromancer_A08']){
  assert.match(option(c,id).reason,/魂/);
  blocked(c,id,/魂/);
 }
 assert.match(option(c,'necromancer_A06').reason,/亡霊/);
 blocked(c,'necromancer_A06',/亡霊/);
 act(c,'necromancer_A01');
 const soul=c.b.allies[0].soul;
 act(c,'necromancer_A02');
 assert.equal(c.b.allies[0].soul,soul-1);
 assert.equal(c.b.allies[0].ghost.charges,2);
 c.b=JSON.parse(JSON.stringify(c.b));
 act(c,'necromancer_A06');assert.equal(c.b.allies[0].ghost.charges,1);
 act(c,'necromancer_A06');assert.equal(c.b.allies[0].ghost,undefined);
 const ghostAttack=data.skills.get('necromancer_A06');
 assert.equal(effectiveSkill(data,c.member,ghostAttack,{generation:0}).effect.m,.9);
 assert.equal(effectiveSkill(data,c.member,ghostAttack).effect.m,1.05);
 assert.equal(skillMp(data,c.member,ghostAttack,{battle:c.b,actor:0}),4);
});

test('加速は通常経過では間に合わない予兆だけを対象にし、遠星を1機会早める',()=>{
 const c=fixture('astrologer',{count:3});
 for(const id of ['astrologer_A01','astrologer_A05','astrologer_A06'])teach(c,id);
 act(c,'astrologer_A01');
 assert.match(option(c,'astrologer_A06').reason,/予兆|加速/);
 blocked(c,'astrologer_A06',/予兆|加速/,{resourceIndex:0});
 act(c,'astrologer_A05');
 assert.deepEqual(option(c,'astrologer_A06').natureChoices.map(x=>x.index),[0]);
 assert.equal(c.b.allies[0].forecasts[0].id,'astrologer_A05');
 const hp=c.b.enemies[1].hp;
 act(c,'astrologer_A06',{resourceIndex:0});
 assert.ok(c.b.enemies[1].hp<hp);
 assert.equal(c.b.allies[0].forecasts.length,0);
});

test('大星図は保存済みの予兆から生存者全員を守り、MP回復の契機は一度に限る',()=>{
 for(const generation of [0,1]){
  const c=fixture('astrologer',{count:3});
  c.b.combatRulesGeneration=generation;c.member.combatRulesGeneration=generation;
  teach(c,'astrologer_U01');teach(c,'astrologer_P04');
  c.member.mp=20;
  act(c,'astrologer_U01');
  assert.equal(c.b.allies[0].forecasts.length,2);
  c.b=JSON.parse(JSON.stringify(c.b));
  c.game.party[5].hp=0;
  const hp=c.b.enemies[1].hp;
  act(c,null);
  assert.ok(c.b.enemies[1].hp<hp);
  assert.equal(c.b.allies[0].starMpRestored,1);
  assert.equal(c.b.allies.filter(a=>a.masterEffects.astrologer_U01?.shield>0).length,generation===1?5:1);
  assert.equal(c.b.allies[5].masterEffects.astrologer_U01,undefined);
 }
});

test('星路変更は選んだ予兆ごとに別の生存敵を要求する。通常の予約が全て潰れる場合には扱わない',()=>{
 const c=fixture('astrologer',{count:3});
 for(const id of ['astrologer_A01','astrologer_A07'])teach(c,id);
 act(c,'astrologer_A01',{target:0});
 const choices=option(c,'astrologer_A07').natureChoices;
 assert.match(choices[0].targetReasons[0],/別/);
 assert.equal(choices[0].targetReasons[1],'');
 blocked(c,'astrologer_A07',/別/,{target:0,resourceIndex:0});
 c.b.enemies[0].hp=0;
 const before=c.b.enemies[1].hp;
 act(c,'astrologer_A07',{target:1,resourceIndex:0});
 assert.ok(c.b.enemies[1].hp<before);
 act(c,'astrologer_A01',{target:1});
 c.b.enemies[2].hp=0;
 assert.match(option(c,'astrologer_A07').reason,/予兆/);
 blocked(c,'astrologer_A07',/予兆/,{target:1,resourceIndex:0});
});

test('星の導きは導きを発生させない大星図の全体防護へは装着できない',()=>{
 const c=fixture('astrologer',{count:2});
 teach(c,'astrologer_U01');teach(c,'astrologer_A08');
 act(c,'astrologer_U01');
 const choices=option(c,'astrologer_A08').natureChoices;
 assert.deepEqual(choices.map(x=>x.index),[0]);
 assert.equal(c.b.allies[0].forecasts[0].type,'attack_all');
 assert.equal(c.b.allies[0].forecasts[1].type,'party_shield');
 blocked(c,'astrologer_A08',/資源/,{resourceIndex:1});
 act(c,'astrologer_A08',{resourceIndex:0});
 assert.ok(c.b.allies[0].starGuide?.rate>0);
});
