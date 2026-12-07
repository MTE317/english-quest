import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { actionOptions, createBattle, makeEnemy, resolvePending, setPending, skillMp } from '../js/battle.js';
import { maxHp, maxMp } from '../js/character.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { effectiveSkill, equipSkill } from '../js/growth.js';

const data = loadData({worldLayout:'map5'});
function fixture(job, id, level = 1, generation = 1) {
  const specs = defaultPartySpecs(data);
  specs[0].job = job;
  const game = createNewGame(data,specs);
  const m = game.party[0];
  m.lv = 25;
  m.combatRulesGeneration = generation;
  m.hp = maxHp(data,m);
  m.mp = maxMp(data,m);
  m.learned.push(id);
  (m.skillLevels ??= {})[id] = level;
  equipSkill(data,m,id);
  const b = createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:25})],seed:7});
  b.round = 1;
  b.combatRulesGeneration = generation;
  const opt = () => actionOptions(data,game,b,0).skills.find(row => row.skill.id===id);
  const use = target => {
    b.turn = {side:'ally',i:0,bleedProcessed:true};
    b.queue = [{side:'ally',i:1}];
    setPending(b,{type:'skill',skillId:id,target},{wordId:'probe'});
    return resolvePending(data,game,b,true);
  };
  return {game,m,b,opt,use};
}

test('奉納の祈りは回復量が0のとき行動・MP・一戦一回の枠を消費しない', () => {
  const id = 'shrine_maiden_A09';
  const c = fixture('shrine_maiden',id,3);
  const cost = skillMp(data,c.m,c.opt().skill,{battle:c.b,actor:0});
  const before = c.m.mp;
  assert.equal(cost,9);
  assert.match(c.opt().reason,/MPを回復できる味方/);
  assert.match(c.use(null).blocked,/MPを回復できる味方/);
  assert.equal(c.m.mp,before);
  assert.equal(c.m.ultimateGauge,0);
  assert.equal(c.b.turn.i,0);
  assert.ok(!c.b.allies[0].once.includes(id));
  const target = c.game.party[2];
  target.mp = maxMp(data,target)-1;
  assert.equal(c.opt().reason,'');
  assert.equal(c.use(null).blocked,undefined);
  assert.equal(c.m.mp,before-cost);
  assert.equal(target.mp,maxMp(data,target));
  assert.ok(c.b.allies[0].once.includes(id));
});

test('水祓は治せる味方を選べるが、治療不能な対象にはMPも手番も使わない', () => {
  const c = fixture('shrine_maiden','shrine_maiden_A02',3);
  assert.match(c.opt().reason,/治せる状態異常/);
  c.b.allies[1].statuses.petrify={turns:4};
  assert.match(c.opt().reason,/治せる状態異常/);
  c.b.allies[2].statuses.poison={turns:2};
  const before = c.m.mp;
  assert.equal(c.opt().reason,'');
  assert.match(c.opt().allyTargetReasons[3],/治せる状態異常/);
  assert.match(c.use(3).blocked,/治せる状態異常/);
  assert.equal(c.m.mp,before);
  assert.equal(c.b.turn.i,0);
  assert.equal(c.use(2).blocked,undefined);
  assert.ok(!c.b.allies[2].statuses.poison);
  assert.ok(c.b.allies[1].statuses.petrify);
});

test('聖騎士の個別調整は習得済みの段階とAPを保持し、旧戦闘規則に遡及しない', () => {
  for(const [id,level,oldPower,power,oldMp,mp] of [
    ['paladin_A04',3,1.3,1.4,3,3],
    ['paladin_A08',5,1.1,1.25,6,4],
  ]){
    const c=fixture('paladin',id,level);
    const skill=data.skills.get(id);
    const modern=effectiveSkill(data,c.m,skill), legacy=effectiveSkill(data,c.m,skill,{generation:0});
    assert.equal(modern.effect.m,power);
    assert.equal(legacy.effect.m,oldPower);
    assert.equal(modern.mp,mp);
    assert.equal(legacy.mp,oldMp);
    assert.equal(modern.level,level);
    assert.equal(modern.apToLearn,legacy.apToLearn);
    assert.deepEqual(modern.effect.levels.map(x=>x.ap),legacy.effect.levels.map(x=>x.ap));
  }
  const old=fixture('shrine_maiden','shrine_maiden_A09',3,0);
  assert.equal(old.opt().reason,'');
  assert.equal(old.opt().skill.mp,12);
});
