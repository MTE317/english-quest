import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { makeFixedEquipmentGear } from '../js/fixed-equipment.js';
import { createBattle, makeEnemy, setPending, resolvePending, collectBattleHits } from '../js/battle.js';

const data = await loadPublicGameData();
const miss = 'パピリオンへの攻撃ははずれた';
const evade = 'パピリオンは攻撃を回避した';

function fixture({ skillId, weapon = 'sword', evasion = 0, sleep = false, seed = 42, all = false } = {}) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const actor = 0, member = game.party[actor];
  if (skillId) {
    member.job = data.skills.get(skillId).job;
    if (!member.visitedJobs.includes(member.job)) member.visitedJobs.push(member.job);
  }
  member.learned = skillId ? [skillId] : [];
  member.loadout = { actions: member.learned.slice(), passives: [], ultimate: [] };
  const catalog = data.fixedEquipmentCatalog;
  const model = catalog.models.find(x => x.category === 'weapon' && x.subtype === weapon && x.star === 2);
  assert.ok(model, weapon);
  member.equip = { weapon: makeFixedEquipmentGear(catalog, game, model.id, 0) };
  member.lv = 35;
  member.hp = maxHp(data, member);
  member.mp = maxMp(data, member);
  const enemy = Object.assign(makeEnemy(data, 'paper_golem', { lv: 1 }), { hp: 100000, maxHp: 100000, evasion });
  const enemies = [enemy];
  if (all) enemies.push(Object.assign(makeEnemy(data, 'goblin', { lv: 1 }), { hp: 100000, maxHp: 100000, evasion: 0 }));
  const b = createBattle(data, game, { enemies, seed });
  if (sleep) b.enemies[0].statuses.sleep = { turns: 3, n: 1 };
  b.round = 1;
  b.turn = { side: 'ally', i: actor, bleedProcessed: true };
  setPending(b, skillId ? { type: 'skill', skillId, target: 0 } : { type: 'attack', target: 0 }, {});
  return { b, game };
}

function act({b, game}) {
  const hits = collectBattleHits(b, () => assert.equal(resolvePending(data, game, b, true).blocked, undefined));
  return { hits, log: b.log, damage: 100000 - b.enemies[0].hp };
}

test('公開装備の通常攻撃・物理・魔法で完全回避の対象名を表示する', () => {
  for (const skillId of [undefined, 'V2-warrior-A01', 'V2-black_mage-A01']) {
    const result = act(fixture({ skillId, weapon: skillId?.includes('black_mage') ? 'staff' : 'sword', evasion: 1 }));
    assert.equal(result.damage, 0, skillId);
    assert.equal(result.hits.length, 0);
    assert.equal(result.log.filter(l => l === evade).length, 1, result.log.join('\n'));
    assert.ok(!result.log.some(l => l.includes(miss)));
  }
});

test('睡眠中のパピリオンへの猛斧でも固有の空振りを表示し、回避とは区別する', () => {
  let failures = 0, successes = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const ctx = fixture({ skillId: 'V2-berserker-A01', weapon: 'axe', evasion: 1, sleep: true, seed });
    const result = act(ctx);
    if (!result.damage) {
      failures++;
      assert.ok(result.log.includes(miss), result.log.join('\n'));
      assert.ok(!result.log.includes(evade));
      assert.equal(result.hits.length, 0);
      assert.ok(ctx.b.enemies[0].statuses.sleep);
    } else {
      successes++;
      assert.ok(!result.log.includes(miss));
      assert.ok(!result.log.includes(evade));
    }
    assert.ok(result.log.some(l => l.includes('猛斧！')));
  }
  assert.ok(failures > 0 && successes > 0);
});

test('全体攻撃では回避された敵と命中した敵の結果をそれぞれ表示する', () => {
  const ctx = fixture({ skillId: 'V2-black_mage-A04', weapon: 'staff', evasion: 1, all: true });
  const result = act(ctx);
  assert.equal(result.damage, 0);
  assert.ok(result.log.includes(evade), result.log.join('\n'));
  assert.ok(ctx.b.enemies[1].hp < 100000);
  assert.ok(result.log.some(l => l.includes(ctx.b.enemies[1].name+'に ') && l.includes('のダメージ')));
  assert.deepEqual(ctx.b.enemies[0].statuses, {});
});

test('多段攻撃は一部回避と命中したダメージを併記し、全段回避は回数を表示する', () => {
  const skillId = 'V2-monk-A02', weapon = 'fist';
  const all = act(fixture({ skillId, weapon, evasion: 1 }));
  assert.equal(all.damage, 0);
  assert.ok(all.log.includes(evade+'（2回）'), all.log.join('\n'));
  let partial = false;
  for (let seed = 1; seed <= 30; seed++) {
    const result = act(fixture({ skillId, weapon, evasion: .5, seed }));
    if (result.damage > 0 && result.log.includes(evade)) {
      assert.ok(result.log.some(l => l.includes('パピリオンに ') && l.includes('のダメージ')));
      assert.equal(result.log.filter(l => l === evade).length, 1);
      partial = true;
      break;
    }
  }
  assert.ok(partial);
});

test('回答待ちの保存再開で空振り・回避のログと乱数結果が変わらない', () => {
  const original = fixture({ evasion: 1 });
  const restored = JSON.parse(JSON.stringify(original));
  act(original);
  act(restored);
  assert.deepEqual(restored, original);
});
