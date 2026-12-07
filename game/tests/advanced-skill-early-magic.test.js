import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveSkill } from '../js/growth.js';
import { skillMp, actionOptions } from '../js/battle.js';
import { fixture, teach, act, data, fieldProbe, speedProbe } from '../verification/advanced-skill-audit/early-magic.mjs';

test('精霊術士：場の庇護は場の属性だけに効き、風の場と併せても無対策より被害を抑える', () => {
  let before=0, fieldOnly=0, protectedDamage=0;
  for(let i=1;i<=24;i++){
    const seed=Math.imul(i,0x9e3779b1)>>>0;
    before+=fieldProbe({seed,rate:0});
    fieldOnly+=fieldProbe({seed});
    protectedDamage+=fieldProbe({seed,guard:true});
    assert.equal(fieldProbe({seed,element:'earth',guard:true}),fieldProbe({seed,element:'earth'}));
  }
  assert.ok(protectedDamage < before && before < fieldOnly);
  const c=fixture('elementalist');
  teach(c,'elementalist_A07');
  const opt=actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id==='elementalist_A07');
  assert.match(opt.reason,/場/);
  const beforeMp=c.member.mp;
  const attempt=act(c,'elementalist_A07');
  assert.equal(c.member.mp,beforeMp);
  assert.match(attempt.blocked,/場/);
  assert.equal(c.b.turn.i,0);
});

test('踊り子：鼓舞は先に使っても味方の次の行動順計算まで残り、旧世代は変更しない', () => {
  const c=fixture('dancer');
  teach(c,'dancer_A02',3);
  assert.equal(effectiveSkill(data,c.member,data.skills.get('dancer_A02'),{generation:0}).effect.rules.dance_spd_turns,undefined);
  assert.equal(effectiveSkill(data,c.member,data.skills.get('dancer_A02')).effect.rules.dance_spd_turns,2);
  const base=speedProbe();
  const buff=speedProbe({buff:true});
  assert.deepEqual(buff.pending,[2,2,2,2,2,2]);
  assert.deepEqual(buff.after,[2,1,1,1,1,2]);
  const spdQueue = q=>Object.fromEntries(q.filter(x=>x[0]==='ally').map(x=>[x[1],x[2]]));
  const before=spdQueue(base.queue),after=spdQueue(buff.queue);
  for(const i of [1,2,3,4])assert.ok(after[i]>before[i],i);
});

test('踊り子：結びの風は律動2の単体決着で伸び、MPの退行と律動の残留がない', () => {
  const c=fixture('dancer');
  teach(c,'dancer_A05',1);
  const skill=data.skills.get('dancer_A05');
  const legacy=effectiveSkill(data,c.member,skill,{generation:0});
  const current=effectiveSkill(data,c.member,skill);
  assert.deepEqual([legacy.mp,legacy.effect.m],[6,.9]);
  assert.deepEqual([current.mp,current.effect.m],[4,1.2]);
  assert.equal(skillMp(data,c.member,skill,{battle:c.b,actor:0}),5);
  c.b.allies[0].rhythm=2;
  const hp=c.enemies[0].hp,mp=c.member.mp;
  act(c,'dancer_A05');
  assert.ok(c.enemies[0].hp<hp);
  assert.equal(mp-c.member.mp,5);
  assert.equal(c.b.allies[0].rhythm,0);
});

for(const id of ['dancer_A06','dancer_U01']){
 test(`踊り子：${id}の次撃強化は補助で消費せず、通常攻撃で一度だけ発動`,()=>{
  const buffed=fixture('dancer',{count:3});
  const plain=fixture('dancer',{count:3});
  teach(buffed,id);teach(buffed,'dancer_A02');teach(plain,'dancer_A02');
  const effect=id+':damage';
  act(buffed,id);
  assert.equal(buffed.b.allies[0].masterEffects[effect].nextDamage.direct,true);
  act(buffed,'dancer_A02');
  assert.equal(buffed.b.allies[0].masterEffects[effect].remaining,1);
  act(plain,'dancer_A02');
  act(buffed,null,{seed:42});
  act(plain,null,{seed:42});
  assert.ok(buffed.enemies[0].hp < plain.enemies[0].hp);
  assert.equal(buffed.b.allies[0].masterEffects[effect],undefined);
 });
}

test('精霊術士：自分の場がない解き放ちはMPも手番も消費せず、味方の場は保持する',()=>{
 const c=fixture('elementalist');
 teach(c,'elementalist_A08');
 for(const existing of [undefined,{element:'wind',rate:.15,remaining:2,source:1,grantedClock:-1}]){
  c.b.field=existing;
  const find=()=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id==='elementalist_A08');
  assert.match(find().reason,/自分/);
  const mp=c.member.mp;
  assert.match(act(c,'elementalist_A08').blocked,/自分/);
  assert.equal(c.b.turn.i,0);
  assert.equal(c.member.mp,mp);
  assert.equal(c.b.field,existing);
 }
});
