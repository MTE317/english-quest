import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { actionOptions, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillMp } from '../js/battle.js';
import { makeGear, maxHp } from '../js/character.js';
import { effectiveSkill, equipSkill } from '../js/growth.js';
import { skillDetails } from '../js/ui/skill-details.js';
import { upgradePreview } from '../js/ui/skill-upgrade.js';

const data = await loadLiveData();
const id = key => 'V2-' + key;
function setup(keys, weapon = 'sword_t1', count = 1, seed = 1221) {
  const game = createNewGame(data, defaultPartySpecs(data));
  for (const member of game.party.slice(0, count)) {
    const job = data.skills.get(id(keys[0])).job;
    Object.assign(member, {job, visitedJobs:[job], lv:70, mp:800, ultimateGauge:100, learned:keys.map(id),
      loadout:{actions:[], passives:[], ultimate:[]}, skillLevels:{}});
    member.equip.weapon = makeGear(game, weapon);
    for (const key of keys) equipSkill(data, member, id(key));
    member.hp = maxHp(data, member);
  }
  const enemy = {...makeEnemy(data, 'slime'), hp:30000, maxHp:30000, evasion:0};
  const b = createBattle(data, game, {enemies:[enemy], seed});
  b.queue = [{side:'ally', i:0}];
  nextTurn(data, game, b);
  function cast(key, i = 0) {
    const member = game.party[i];
    b.turn = {side:'ally', i};
    const before = member.mp;
    const action = key ? {type:'skill', skillId:id(key), target:0} : {type:'attack', target:0};
    const cost = key ? skillMp(data, member, data.skills.get(id(key)), {battle:b, actor:i}) : 0;
    setPending(b, action, {answerIndex:0});
    const result = resolvePending(data, game, b, true);
    assert.ok(!result.blocked, result.blocked);
    assert.equal(before - member.mp, cost, key);
    return cost;
  }
  return {game, b, enemy:b.enemies[0], cast};
}

for (const [key, status, weapon] of [['assassin-A05','sleep','dagger_t1'], ['witch-A01','freeze','staff_t1']]) {
  test(key + ' はHPを削ったときだけ維持し、別の味方にも回数を共有する', () => {
    const {enemy, cast} = setup([key], weapon, 2);
    const state = enemy.statuses[status] = {turns:2};
    enemy.buffs.barrier = [99000, 2];
    cast(key);
    assert.equal(enemy.hp, 30000);
    assert.deepEqual(state, {turns:2});
    delete enemy.buffs.barrier;
    cast(key);
    assert.ok(enemy.hp < 30000);
    assert.deepEqual(enemy.statuses[status], {turns:2, preserved:true});
    cast(key, 1);
    assert.equal(enemy.statuses[status], undefined);
    enemy.statuses[status] = {turns:1};
    cast(key);
    assert.equal(enemy.statuses[status].turns, 1);
    cast(null);
    assert.equal(enemy.statuses[status], undefined);
  });
  test(key + ' はボス・別種の状態を維持しない', () => {
    for (const boss of [true, false]) {
      const {enemy, cast} = setup([key], weapon);
      const kind = boss ? status : status === 'sleep' ? 'freeze' : 'sleep';
      enemy.boss = boss;
      enemy.statuses[kind] = {turns:1};
      cast(key);
      assert.ok(enemy.hp < 30000);
      assert.equal(enemy.statuses[kind], undefined);
    }
  });
}

test('宵針で睡眠を維持しても眠り矢のダメージ増加は使い切る', () => {
  const damage = [false, true].map(mark => {
    const {b, enemy, cast} = setup(['assassin-A05'], 'dagger_t1');
    enemy.statuses.sleep = {turns:2};
    if (mark) enemy.f2Arrow = {all:true, until:b.round + 1};
    cast('assassin-A05');
    assert.ok(enemy.statuses.sleep.preserved);
    assert.ok(!enemy.f2Arrow);
    return 30000 - enemy.hp;
  });
  assert.ok(Math.abs(damage[1] - damage[0] * 1.3) < 2);
});

test('霜の鎌で凍結を維持した一撃だけ使い魔が追撃せず、回数も残る', () => {
  const {b, enemy, cast} = setup(['witch-A02','witch-A01'], 'staff_t1');
  cast('witch-A02');
  const familiar = b.allies[0].familiar, uses = familiar.uses;
  enemy.statuses.freeze = {turns:2};
  cast('witch-A01');
  assert.ok(enemy.statuses.freeze.preserved);
  assert.equal(familiar.uses, uses);
  cast('witch-A01');
  assert.ok(!enemy.statuses.freeze);
  assert.equal(familiar.uses, uses - 1);
});

test('紋刃は紋の付与中だけ2MP軽減し、選択可否にも反映する', () => {
  const key = 'spellblade-A04';
  const {game, b, cast} = setup([key,'spellblade-A01']);
  const cost = cast(key);
  cast('spellblade-A01');
  game.party[0].mp = cost - 2;
  const option = actionOptions(data, game, b, 0).skills.find(o => o.skill.id === id(key));
  assert.ok(!option.reason, option.reason);
  assert.equal(cast(key), cost - 2);
  assert.equal(game.party[0].mp, 0);
  game.party[0].mp = cost;
  b.allies[0].weaponEnchant = null;
  assert.equal(cast(key), cost);
});

test('一文字の連用は2回目から2MP減少。別行動で解除し、省力の型とも併用できる', () => {
  const key = 'sword_saint-A01';
  const {cast} = setup([key]);
  const cost = cast(key);
  assert.equal(cast(key), cost - 2);
  assert.equal(cast(key), cost - 2);
  cast(null);
  assert.equal(cast(key), cost);
  const passive = setup([key, 'sword_saint-P03']);
  assert.equal(passive.cast(key), cost);
  assert.ok(passive.cast(key) < cost - 2);
});

test('神光は本人の神楽5種で緊急度の高い異常を1人1種だけ治療する', () => {
  const key = 'shrine_maiden-A03';
  for (const suffix of ['A01','A04','A05','A11','U01']) {
    const dance = 'shrine_maiden-' + suffix;
    const {b, cast} = setup([dance,key], 'staff_t1');
    cast(dance);
    b.allies[1].statuses = {poison:{turns:3}, curse:{turns:3}};
    b.allies[2].statuses = {paralysis:{turns:2}, doom:{turns:2}};
    cast(key);
    assert.deepEqual(Object.keys(b.allies[2].statuses), ['doom'], dance);
    assert.deepEqual(Object.keys(b.allies[1].statuses), ['poison','curse']);
  }
});

test('神楽なし・他人の神楽・全量吸収では神光の治療が発動しない', () => {
  const key = 'shrine_maiden-A03', dance = 'shrine_maiden-A01';
  const {b, enemy, cast} = setup([dance,key], 'staff_t1', 2);
  b.allies[2].statuses.poison = {turns:3};
  cast(key);
  assert.ok(b.allies[2].statuses.poison);
  cast(dance, 1);
  cast(key);
  assert.ok(b.allies[2].statuses.poison);
  cast(dance);
  enemy.buffs.barrier = [99000,2];
  cast(key);
  assert.ok(b.allies[2].statuses.poison);
});

test('詳細と強化比較は効果の単位・対象・固定HP・条件を区別する', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  function read(key, level = 1) {
    const s = data.skills.get(id(key));
    const m = {...game.party[0], job:s.job, learned:[s.id], skillLevels:{[s.id]:level}};
    const detail = skillDetails(data, m, s);
    const rows = Object.fromEntries(detail.rows.map(row => [row.label,row.value]));
    return {rows, description:detail.description, preview:upgradePreview(data,m,s), rules:effectiveSkill(data,m,s).effect.rules};
  }
  const crit = read('samurai-P07');
  assert.equal(crit.rows.通常攻撃の会心ダメージ倍率, '+0.3倍');
  assert.equal(crit.rows.会心率, undefined);
  assert.equal(crit.preview.rows[0].before, '+0.3倍');
  assert.equal(read('samurai-P07',5).rows.通常攻撃の会心ダメージ倍率, '+0.45倍');
  assert.equal(read('apothecary-A09').rows.次の処方の回復倍率, '1.65倍');
  assert.equal(read('apothecary-A09').rows.次の召喚の倍率, undefined);
  assert.equal(read('alchemist-A05').rows.基本持続, '解除されるまで');
  assert.equal(read('pirate-A04').rows['初巡の補正後（耐性なし）'], '60%');
  assert.equal(read('gladiator-P02').rows.命中, '+8pt');
  assert.equal(read('shrine_maiden-P02').rows.異常耐性, '+10pt');
  assert.equal(read('warrior-A02').rows.対象の選択, '1〜4体を選択');
  assert.match(read('warrior-A02').description, /選んだ敵/);
  assert.doesNotMatch(read('warrior-A02').description, /眠|睡眠/);
  for (const key of ['hero-P04','saint-P04']) for (const level of [1,2,3,4,5]) {
    const {rows} = read(key,level);
    assert.equal(rows.生存時のHP, '1');
    assert.equal(Object.keys(rows).filter(k => k.includes('障壁')).length, level > 1 ? 1 : 0);
  }
});

test('睡眠が切れる前の再付与では維持できる回数が戻らない', () => {
  const {enemy, cast} = setup(['assassin-A05', 'thief-A06'], 'dagger_t1');
  enemy.statuses.sleep = {turns:1};
  cast('assassin-A05');
  const initial = enemy.statuses.sleep;
  for (let n = 0; n < 12 && enemy.statuses.sleep === initial; n++) cast('thief-A06');
  assert.notEqual(enemy.statuses.sleep, initial);
  assert.ok(enemy.statuses.sleep.preserved);
  cast('assassin-A05');
  assert.equal(enemy.statuses.sleep, undefined);
});
