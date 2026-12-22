import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { makeGear, maxHp } from '../js/character.js';
import { equipSkill } from '../js/growth.js';

const data = await loadLiveData();
const fresh = createNewGame(data, defaultPartySpecs(data));
const id = key => 'V2-' + key;

function setup(keys, weapon = 'staff_t1') {
  const game = structuredClone(fresh);
  function train(i, skills, lv, main) {
    const member = game.party[i], job = data.skills.get(id(skills[0])).job;
    Object.assign(member, {job, visitedJobs:[job], lv, mp:800, learned:skills.map(id),
      loadout:{actions:[], passives:[], ultimate:[]}, skillLevels:{}});
    member.equip.weapon = makeGear(game, main);
    for (const key of skills) equipSkill(data, member, id(key));
    member.hp = maxHp(data, member);
  }
  train(0, keys, 70, weapon);
  const enemy = {...makeEnemy(data, 'slime'), hp:30000, maxHp:30000, evasion:0};
  const b = createBattle(data, game, {enemies:[enemy], seed:1234});
  b.round = 1;
  function cast(key, target = 0, actor = 0) {
    b.turn = {side:'ally', i:actor};
    setPending(b, key ? {type:'skill', skillId:id(key), target} : {type:'attack', target}, {answerIndex:0});
    const result = resolvePending(data, game, b, true);
    assert.ok(!result.blocked, result.blocked);
  }
  return {game, b, train, cast};
}

const shields = ['hero-A02','hero-A03','white_mage-A01'];
function shieldSetup(key) {
  return key === 'white_mage-A01' ? setup([key,'white_mage-P08']) : setup([key], 'sword_t1');
}
function shieldTotal(unit) {
  return Object.values(unit.masterEffects).reduce((n, effect) => n + (effect.shield ?? 0), unit.buffs.barrier?.[0] ?? 0);
}

test('勇者の護衛・手当てと聖杖の余剰回復は、加護との付与順にかかわらず合計HP50%以内', () => {
  for (const key of shields) for (const first of [true,false]) {
    const {game,b,train,cast} = shieldSetup(key);
    train(2, ['paladin-A02'], 70, 'sword_t1');
    const member = game.party[1], hp = maxHp(data, member);
    member.hp = key === 'white_mage-A01' ? hp - 1 : 10;
    if (first) cast('paladin-A02', 1, 2);
    cast(key, 1);
    if (!first) {
      assert.equal(shieldTotal(b.allies[1]), Math.floor(hp * .10));
      cast('paladin-A02', 1, 2);
    }
    assert.equal(shieldTotal(b.allies[1]), Math.floor(hp * .5), key);
  }
});

test('生命障壁があると残り枠まで付与し、同じ護衛の更新で既存量を二重に差し引かない', () => {
  const {game,b,cast} = shieldSetup('hero-A02');
  game.party[1].hp = 10;
  const target = b.allies[1], cap = Math.floor(maxHp(data,game.party[1]) * .5);
  target.buffs.barrier = [15, 3];
  target.masterEffects.blessing = {shield:cap - 22, remaining:3};
  cast('hero-A02', 1);
  const shield = target.masterEffects[id('hero-A02')];
  assert.equal(shield.shield, 7);
  shield.shield = 2;
  cast('hero-A02', 1);
  assert.equal(shieldTotal(target), cap);
});

test('聖盾の心得は盾装備中の受け手だけに加護・神籬・勇者・聖杖の障壁を1回だけ増幅する', () => {
  for (const key of ['paladin-A02','shrine_maiden-A07',...shields]) {
    const amounts = ['none','on','unequipped'].map(mode => {
      const {game,b,cast,train} = shieldSetup(key);
      train(1, ['paladin-P05'], 50, 'sword_t1');
      const target = game.party[1];
      if (mode === 'none') target.loadout.passives = [];
      if (mode === 'unequipped') target.equip.offhand = null;
      target.hp = key === 'white_mage-A01' ? maxHp(data,target) - 1 : 10;
      cast(key, 1);
      return shieldTotal(b.allies[1]);
    });
    const [base, boosted, noShield] = amounts;
    assert.ok(base > 0 && Math.abs(boosted - base * 1.2) <= 1, key + ' ' + amounts);
    assert.equal(noShield, base, key);
  }
});

test('祓魔の光は清めの手の治療・単体蘇生・全体蘇生の成功直後だけ1.35倍', () => {
  function damage(key, interrupt = false) {
    const {game,b,cast} = setup(['saint-A03', ...(key ? [key] : [])]);
    if (key === 'saint-A04') b.allies[1].statuses.poison = {turns:2};
    if (key === 'saint-A06' || key === 'saint-A09') game.party[1].hp = 0;
    if (key) cast(key, 1);
    assert.ok(game.party[1].hp > 0 && !b.allies[1].statuses.poison);
    if (interrupt) cast(null);
    const before = b.enemies[0].hp;
    b.rng = 1234;
    cast('saint-A03');
    return before - b.enemies[0].hp;
  }
  const base = damage();
  assert.ok(base > 0);
  for (const key of ['saint-A04','saint-A06','saint-A09']) assert.ok(Math.abs(damage(key) - base * 1.35) <= 1, key);
  assert.equal(damage('saint-A04', true), base);
  assert.equal(damage('saint-A01'), base);
});

test('食事の備えは受け手ごとに即時・継続・配膳へ1回だけ適用し、料理以外の回復に影響しない', () => {
  for (const key of ['cook-A02','cook-A05','cook-A09','druid-A06']) {
    const [base, boosted] = [false,true].map(enabled => {
      const {game,b,train,cast} = setup([key]);
      train(1, ['cook-P02'], 50, 'sword_t1');
      if (!enabled) game.party[1].loadout.passives = [];
      game.party[1].hp = 1;
      cast(key, 1);
      if (key !== 'cook-A02') {
        const saved = JSON.parse(JSON.stringify(b));
        saved.queue = key === 'cook-A09' ? [] : [{side:'ally',i:1}];
        nextTurn(data,game,saved);
        if (key !== 'cook-A09') {
          setPending(saved, {type:'attack',target:0}, {answerIndex:0});
          resolvePending(data,game,saved,true);
        }
      }
      return game.party[1].hp - 1;
    });
    assert.ok(base > 0, key);
    if (key === 'druid-A06') assert.equal(boosted, base);
    else assert.ok(Math.abs(boosted - base * 1.15) <= 1, key + ' ' + [base, boosted]);
  }
});

test('強化した不屈の灯の救助時にも受け手の聖盾の心得を適用する', () => {
  const {game,b,train} = setup(['hero-P04'], 'sword_t1');
  game.party[0].skillLevels[id('hero-P04')] = 5;
  for (let i = 1; i < game.party.length; i++) {
    train(i, ['paladin-P05'], 50, 'sword_t1');
    game.party[i].equip.offhand = makeGear(game, 'shield_t1');
    game.party[i].hp = 1;
  }
  b.enemies[0].str = 5000;
  b.queue = [{side:'enemy',i:0},{side:'ally',i:0}];
  nextTurn(data,game,b);
  const index = b.allies.findIndex(a => a.masterEffects.f2Ward);
  assert.ok(index > 0, JSON.stringify(b.log));
  assert.equal(game.party[index].hp, 1);
  assert.equal(shieldTotal(b.allies[index]), Math.round(maxHp(data,game.party[index]) * .05 * 1.2));
});
