import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun, useIncense, fieldItemChange, useItemOutsideBattle, returnToTown } from '../js/dungeon.js';
import { worldNode } from '../js/world-journey.js';
import { availableIncense, incenseForDeparture } from '../js/ui/expedition-incense.js';
import { sharedExperience } from '../js/ui/expedition-ui.js';

const data = await loadLiveData();
const grass = worldNode(data, '01');
function fresh() {
  const game = createNewGame(data, defaultPartySpecs(data));
  Object.assign(game.items, { search_1: 2, reward_mana_2: 1, bounty_lure_1: 1, eres_fire_1: 1,
    eres_ice_1: 1, sres_dot_1: 2, healing_incense: 2, potion: 3, antidote: 1 });
  return game;
}

test('出発前の4枠は消費せず、入場できたときだけ各1個を消費。途中の上書き・帰還でも出発時の設定を保持', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  const plan = { reward: 'search_1', target: { category: 'armor', kind: null },
    encounter: 'bounty_lure_1', element: 'eres_fire_1', status: 'sres_dot_1' };
  const before = { ...session.game.items };
  assert.deepEqual(availableIncense(data, session.game, grass, plan), plan);
  const options = { dungeonId: grass.id, stoneId: '00', seed: 48312, ...incenseForDeparture(plan) };
  assert.throws(() => startRun(data, session, { ...options, worldStoneId: 'map_stone_2' }));
  assert.throws(() => startRun(data, session, { ...options, resistanceIncense: { element: 'sres_dot_1' } }));
  assert.equal(session.game.worldJourney.lastDeparture, undefined);
  assert.deepEqual(session.game.items, before);
  startRun(data, session, options);
  const resumed = new GameSession({ storage });
  assert.equal(resumed.run.dropIncense.category, 'armor');
  for (const key of ['reward', 'encounter', 'element', 'status']) {
    assert.equal(resumed.game.items[plan[key]] ?? 0, before[plan[key]] - 1);
  }
  assert.equal(resumed.run.incense.element.battles, 3);
  useIncense(data, resumed, 'eres_ice_1');
  assert.equal(resumed.run.incense.element.itemId, 'eres_ice_1');
  returnToTown(data, resumed, 'return_feather');
  const town = new GameSession({ storage });
  assert.equal(town.game.worldJourney.lastDeparture.dungeonId, grass.id);
  assert.equal(town.game.worldJourney.lastDeparture.resistance.element, 'eres_fire_1');
  assert.deepEqual(availableIncense(data, town.game, grass, plan),
    { reward: plan.reward, status: plan.status, target: plan.target });
});

test('★不一致・賞金首なし・枠違いの香は前回設定から復元しない', () => {
  assert.deepEqual(availableIncense(data, fresh(), worldNode(data, '02'), {
    reward: 'reward_mana_2', encounter: 'bounty_lure_1', status: 'eres_fire_1', target: { category: 'armor' },
  }), {});
});

test('個別の回復量と実行結果が一致し、効果のない薬は減らず、全体回復は1個だけ消費', () => {
  const game = fresh();
  const [one, two, three] = game.party;
  const hp = one.hp;
  for (const id of ['potion', 'antidote', 'healing_incense']) {
    const count = game.items[id];
    assert.throws(() => useItemOutsideBattle(data, game, id, 0), /効果/);
    assert.equal(game.items[id], count);
  }
  one.hp -= 1;
  const change = fieldItemChange(data, data.items.get('potion'), one);
  assert.equal(change.hp, hp);
  assert.equal(one.hp, hp - 1);
  useItemOutsideBattle(data, game, 'potion', 0);
  assert.equal(one.hp, change.hp);
  one.hp = two.hp = 1;
  three.hp = 0;
  useItemOutsideBattle(data, game, 'healing_incense', 0);
  assert.ok(one.hp > 1 && two.hp > 1);
  assert.equal(three.hp, 0);
  assert.equal(game.items.healing_incense, 1);
});

test('全員同じときだけ獲得EXPをまとめる。0EXPと未取得の区別を保つ', () => {
  assert.equal(sharedExperience([{ xp: 45 }, { xp: 45 }]), 45);
  assert.equal(sharedExperience([{ xp: 45 }, { xp: 0 }]), null);
  assert.equal(sharedExperience([{ xp: 0 }]), 0);
  assert.equal(sharedExperience([]), null);
});
