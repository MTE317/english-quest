import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { effectiveSkill, equipSkill } from '../js/growth.js';
import { actionOptions, createBattle, makeEnemy, resolvePending, setPending, skillMp } from '../js/battle.js';

const data=loadData({worldLayout:'map5'});
function fixture({job='berserker',generation=1}={}){
  const specs=defaultPartySpecs(data);specs[0].job=job;
  const game=createNewGame(data,specs),member=game.party[0];
  member.lv=7;
  member.combatRulesGeneration=generation;
  member.hp=maxHp(data,member);
  member.mp=maxMp(data,member);
  const enemy=makeEnemy(data,'goblin',{lv:7});
  enemy.hp=enemy.maxHp=10000;
  enemy.evasion=0;
  const battle=createBattle(data,game,{enemies:[enemy],seed:4451,ruleSnapshot:{combatRulesGeneration:generation}});
  assert.equal(battle.combatRulesGeneration??0,generation);
  battle.round=1;
  return {game,battle,member,ally:battle.allies[0]};
}
function teach(c,id,lv=1){
  c.member.learned.push(id);
  (c.member.skillLevels??={})[id]=lv;
  equipSkill(data,c.member,id);
}
function option(c,id){
  return actionOptions(data,c.game,c.battle,0).skills.find(x=>x.skill.id===id);
}
function use(c,id,target=0){
  c.battle.turn={side:'ally',i:0,bleedProcessed:true};
  c.battle.queue=[{side:'ally',i:1}];
  setPending(c.battle,{type:'skill',skillId:id,target},{wordId:'probe'});
  return resolvePending(data,c.game,c.battle,true);
}
function assertBlocked(c,id,reason){
  const before={mp:c.member.mp,gauge:c.member.ultimateGauge,hp:c.member.hp,rng:c.battle.rng};
  assert.match(option(c,id).reason,reason);
  assert.match(use(c,id).blocked,reason);
  assert.deepEqual({mp:c.member.mp,gauge:c.member.ultimateGauge,hp:c.member.hp,rng:c.battle.rng},before);
  assert.equal(c.battle.turn?.i,0);
  assert.equal(c.battle.pending,null);
}
test('鎮心は空打ちを拒否し、吼えるの解除／怒気と回復には使える',()=>{
  const c=fixture();teach(c,'berserker_A05');teach(c,'berserker_A03');teach(c,'berserker_P01');
  assertBlocked(c,'berserker_A05',/怒気/);
  use(c,'berserker_A03');
  assert.ok(c.ally.masterEffects.berserker_A03);
  assert.equal(option(c,'berserker_A05').reason,'');
  use(c,'berserker_A05');
  assert.ok(!c.ally.masterEffects.berserker_A03);
  c.ally.anger=1;
  c.member.hp-=30;const hp=c.member.hp;
  assert.equal(option(c,'berserker_A05').reason,'');
  use(c,'berserker_A05');
  assert.equal(c.ally.anger,0);
  assert.ok(c.member.hp>hp);
});
test('強行突破の可否は実際に解除できる異常と習得済み技能Lvを参照する',()=>{
  const c=fixture();teach(c,'berserker_A07');
  assertBlocked(c,'berserker_A07',/状態異常/);
  c.ally.statuses.blind={turns:8};
  assertBlocked(c,'berserker_A07',/状態異常/);
  c.member.skillLevels.berserker_A07=3;
  assert.equal(option(c,'berserker_A07').reason,'');
  use(c,'berserker_A07');
  assert.ok(!c.ally.statuses.blind);
  c.ally.statuses.fear={turns:8};
  assert.equal(option(c,'berserker_A07').reason,'');
  use(c,'berserker_A07');
  assert.ok(!c.ally.statuses.fear);
});
test('踏み込み・乱撃の調整は技能ID・強化Lvを保持し、旧世代を変えない',()=>{
  for(const [job,id,oldMp,newMp] of [['berserker','berserker_A09',12,9],['samurai','samurai_A07',6,3]]){
    const live=fixture({job}),old=fixture({job,generation:0});
    teach(live,id,5);teach(old,id,5);
    const s=data.skills.get(id);
    const current=effectiveSkill(data,live.member,s);
    const previous=effectiveSkill(data,old.member,s);
    assert.equal(previous.mp,oldMp);
    assert.equal(current.mp,newMp);
    assert.ok(skillMp(data,live.member,s,{battle:live.battle,actor:0})
      < skillMp(data,old.member,s,{battle:old.battle,actor:0}));
    if(job==='samurai'){
      assert.equal(previous.effect.rules.next_damage.rate,.40);
      assert.equal(current.effect.rules.next_damage.rate,.62);
      assert.match(current.effect.description,/62%/);
    }
    assert.equal(live.member.skillLevels[id],5);
    assert.equal(old.member.skillLevels[id],5);
  }
});
