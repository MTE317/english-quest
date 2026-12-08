import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, maxMp } from '../js/character.js';
import { effectiveSkill, equipSkill, skillMaxLevel } from '../js/growth.js';
import { describeSkillForUI } from '../js/skill-effects.js';
import { grantMasterEffect, masterBuff } from '../js/job-combat.js';
import { actionOptions, allyStatusChance, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../js/battle.js';

const data = loadData({ worldLayout: 'map5' });

function fixture(job, count = 1) {
  const specs = defaultPartySpecs(data);
  specs[0].job = job;
  const game = createNewGame(data, specs);
  const enemies = Array.from({ length: count }, () => ({
    ...makeEnemy(data, 'goblin', { lv: 1 }), hp: 2000, maxHp: 2000,
    weak: [], strongWeak: [], resist: [], immune: [], evasion: 0,
  }));
  const battle = createBattle(data, game, { enemies, seed: 7 });
  battle.round = 1;
  return { game, battle, member: game.party[0] };
}

function teach({ member }, id, level = 1) {
  member.learned.push(id);
  member.skillLevels ??= {};
  member.skillLevels[id] = level;
  equipSkill(data, member, id);
}

function use({ game, battle }, id, target = 0, seed = 7) {
  battle.turn = { side: 'ally', i: 0, bleedProcessed: true };
  battle.queue = [{ side: 'ally', i: 1 }];
  battle.rng = seed;
  setPending(battle, id ? { type: 'skill', skillId: id, target } : { type: 'attack', target }, { wordId: 'probe' });
  return resolvePending(data, game, battle, true);
}

function option({ game, battle }, id) {
  return actionOptions(data, game, battle, 0).skills.find(({ skill }) => skill.id === id);
}

const mp = ({ member, battle }, id) => skillMp(data, member, data.skills.get(id), { battle, actor: 0 });

test('終曲は他人の歌や期限切れでは使用できず、試行してもMP・ゲージ・手番を消費しない', () => {
  const c = fixture('bard');
  teach(c, 'bard_A09');
  grantMasterEffect(c.battle, 1, 'other', { song: true, source: 1, remaining: 2 });
  c.battle.allies[0].masterEffects.expired = { song: true, source: 0, remaining: 0 };
  const before = c.member.mp;
  assert.match(option(c, 'bard_A09').reason, /自分の歌/);
  assert.match(use(c, 'bard_A09').blocked, /自分の歌/);
  assert.equal(c.member.mp, before);
  assert.equal(c.member.ultimateGauge, 0);
  assert.equal(c.battle.turn.i, 0);
});

test('終曲は味方ごとに自分の残り時間が短い歌だけを終了し、ほかの歌を残す', () => {
  const c = fixture('bard');
  teach(c, 'bard_A09');
  grantMasterEffect(c.battle, 0, 'long', { song: true, source: 0, remaining: 3 });
  grantMasterEffect(c.battle, 0, 'short', { song: true, source: 0, remaining: 1 });
  grantMasterEffect(c.battle, 0, 'other', { song: true, source: 1, remaining: 3 });
  const effects = c.battle.allies[0].masterEffects;
  assert.equal(option(c, 'bard_A09').reason, '');
  assert.equal(use(c, 'bard_A09').blocked, undefined);
  assert.equal(effects.short, undefined);
  assert.ok(effects.long && effects.other);
  assert.equal(effects['bard_A09:mp'].nextMpSave.rate, .3);
  assert.equal(c.battle.allies[1].masterEffects['bard_A09:mp'], undefined);
});

test('励ましは満タンの味方を除外し、渡した量と技能分だけ術者のMPを減らす', () => {
  const c = fixture('bard');
  teach(c, 'bard_A05');
  assert.match(option(c, 'bard_A05').reason, /味方がいない/);
  const target = c.game.party[1];
  const full = maxMp(data, target);
  const before = c.member.mp;
  assert.match(use(c, 'bard_A05', 1).blocked, /満タン/);
  assert.equal(c.member.mp, before);
  target.mp = full - 1;
  assert.equal(option(c, 'bard_A05').reason, '');
  assert.equal(mp(c, 'bard_A05'), 1);
  use(c, 'bard_A05', 1);
  assert.equal(target.mp, full);
  assert.equal(c.member.mp, before - 2);
  c.member.mp = 1;
  target.mp = 0;
  assert.match(option(c, 'bard_A05').reason, /残らない/);
});

test('乱れ撃ちLv5は敵5体に1射ずつ、敵1体に5射を使う', () => {
  const hit = count => {
    const c = fixture('hunter', count);
    teach(c, 'hunter_A06', 5);
    const paid = mp(c, 'hunter_A06');
    const before = c.member.mp;
    use(c, 'hunter_A06');
    assert.equal(c.member.mp, before - paid);
    assert.equal(c.member.ultimateGauge, 20);
    return c.battle.enemies.map(enemy => 2000 - enemy.hp);
  };
  const spread = hit(5);
  assert.ok(spread.every(damage => damage > 0));
  assert.equal(hit(1)[0], spread.reduce((total, damage) => total + damage, 0));
});

test('早業は最初の自分の手番に短剣二刀の通常攻撃を上回り、初回補正は繰り越さない', () => {
  const damage = (skill, previousAction = false) => {
    const c = fixture('thief');
    teach(c, 'thief_A01');
    teach(c, 'thief_P06');
    c.member.equip.offhand = makeGear(c.game, 'dagger_t1');
    if (previousAction) use(c, null);
    const before = c.battle.enemies[0].hp;
    use(c, skill);
    return before - c.battle.enemies[0].hp;
  };
  assert.ok(damage('thief_A01') > damage(null));
  assert.ok(damage('thief_A01') > damage('thief_A01', true));
});

test('不退の覚悟の耐性は現行敵で使われる睡眠・凍結・麻痺に効き、合唱は2曲目で発動する', () => {
  const k = fixture('knight');
  teach(k, 'knight_A08');
  const statuses = ['sleep', 'freeze', 'paralysis'];
  const before = statuses.map(id => allyStatusChance(data, k.game, k.battle, 0, id, 1));
  use(k, 'knight_A08');
  statuses.forEach((id, index) => assert.ok(allyStatusChance(data, k.game, k.battle, 0, id, 1) < before[index]));

  const song = withPassive => {
    const c = fixture('bard');
    teach(c, 'bard_A01');
    teach(c, 'bard_A02');
    if (withPassive) teach(c, 'bard_P02');
    use(c, 'bard_A01');
    const first = masterBuff(data, c.game, c.battle, 0, 'def');
    use(c, 'bard_A02');
    return [first, masterBuff(data, c.game, c.battle, 0, 'str')];
  };
  const [plainFirst, plainSecond] = song(false);
  const [boostedFirst, boostedSecond] = song(true);
  assert.equal(boostedFirst, plainFirst);
  assert.ok(boostedSecond > plainSecond);
});

test('対象パッシブは序盤でも消費MPに効き、節約上限は維持する', () => {
  for (const [job, passive, active, before, after] of [
    ['warrior', 'warrior_P01', 'warrior_A01', 3, 2],
    ['monk', 'monk_P04', 'monk_A03', 4, 3],
    ['white_mage', 'white_mage_P05', 'white_mage_A01', 3, 2],
  ]) {
    const c = fixture(job);
    assert.equal(mp(c, active), before);
    teach(c, passive);
    assert.equal(mp(c, active), after);
    c.member.skillLevels[passive] = skillMaxLevel(data.skills.get(passive));
    c.member.equip.weapon.affixes = { MP_SAVE: 100 };
    assert.ok(mp(c, active) >= Math.ceil(before / 2));
  }
});

test('再生の祈りは安い単体再生として、対象の手番開始時に3回回復する', () => {
  const c = fixture('white_mage');
  const id = 'white_mage_A05';
  teach(c, id, 5);
  const target = c.game.party[2];
  target.hp = 1;
  assert.equal(mp(c, id), mp(c, 'white_mage_A01'));
  use(c, id, 2);
  assert.equal(target.hp, 1);
  for (let turn = 1; turn <= 4; turn++) {
    const before = target.hp;
    c.battle.round = turn + 1;
    c.battle.turn = null;
    c.battle.queue = [{ side: 'ally', i: 2 }];
    assert.equal(nextTurn(data, c.game, c.battle).i, 2);
    assert.equal(target.hp > before, turn <= 3);
    setPending(c.battle, { type: 'attack', target: 0 }, { wordId: 'probe' });
    resolvePending(data, c.game, c.battle, true);
  }
});

test('基本技能調整は習得済みの段階に反映し、旧戦闘世代と習得費用を保持する', () => {
  const c = fixture('monk');
  const raw = data.skills.get('monk_A03');
  teach(c, raw.id, 4);
  const current = effectiveSkill(data, c.member, raw);
  const old = effectiveSkill(data, c.member, raw, { generation: 0 });
  assert.equal(current.level, 4);
  assert.equal(current.cost, old.cost);
  assert.equal(current.apToLearn, old.apToLearn);
  assert.deepEqual(current.effect.levels.map(({ ap }) => ap), old.effect.levels.map(({ ap }) => ap));
  assert.equal(current.mp, 4);
  assert.equal(old.mp, 6);
  assert.equal(current.effect.m, 2.15);
  assert.equal(describeSkillForUI(data, current), '敵1体に強力な無属性の気功攻撃。');
});
