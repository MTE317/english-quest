import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { bulkDismantleTargets, bulkDismantleYield, dismantleMany } from '../js/workshop.js';

const data = realGameData();
const defOf = (star) => [...data.equipment.values()].find(e => e.slot === 'weapon' && e.star === star);

function setup() {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.storage.gear = [];
  game.storage.materials = {};
  const add = (star, rarity, extra = {}) => { const g = makeGear(game, defOf(star).id, { rarity, ...extra }); g.rarity = rarity; game.storage.gear.push(g); return g; };
  const items = {
    c1: add(1, 'common'), c1b: add(1, 'common', { affixes: { a: 1, b: 1 } }),
    u1: add(1, 'uncommon'), c2: add(2, 'common'), r2: add(2, 'rare'),
    e1: add(1, 'common'), uq1: add(1, 'unique'),
  };
  items.e1.enh = 2;
  return { game, items };
}

test('★とレアリティの両方に合う所持品だけが対象、強化済みは指定時のみ', () => {
  const { game, items } = setup();
  const pick = (filter) => bulkDismantleTargets(data, game, filter).map(g => g.uid).sort();
  const uids = (...keys) => keys.map(k => items[k].uid).sort();
  assert.deepEqual(pick({ stars: [1], rarities: ['common'] }), uids('c1', 'c1b'));
  assert.deepEqual(pick({ stars: [1], rarities: ['common'], includeEnhanced: true }), uids('c1', 'c1b', 'e1'));
  assert.deepEqual(pick({ stars: [1, 2], rarities: ['common', 'rare'] }), uids('c1', 'c1b', 'c2', 'r2'));
  assert.deepEqual(pick({ stars: [1], rarities: ['unique'] }), uids('uq1'));
  assert.deepEqual(pick({ stars: [], rarities: ['common'] }), []);
  assert.deepEqual(pick({ stars: [1], rarities: [] }), []);
});

test('装備中のものは対象外で、まとめて分解の結果は1個ずつ分解した合計と同じ', () => {
  const { game, items } = setup();
  const member = game.party[0];
  const worn = makeGear(game, defOf(1).id, { rarity: 'common' }); worn.rarity = 'common';
  member.equip.weapon = worn;
  const filter = { stars: [1, 2], rarities: ['common', 'uncommon'] };
  const targets = bulkDismantleTargets(data, game, filter);
  assert.ok(!targets.includes(worn));
  game.storage.materials.enchant_powder = 4;
  items.c1b.craftPaidMaterials = { slime_mat: 3, enchant_powder: 2 };
  const expected = bulkDismantleYield(data, targets);
  assert.equal(expected.count, 4);
  assert.equal(expected.powder, 0);
  assert.deepEqual(expected.craftRefund, { slime_mat: 1 });
  const message = dismantleMany(data, game, filter, { ...expected, uids: targets.map(gear => gear.uid) });
  assert.match(message, /装備4個を分解/);
  assert.doesNotMatch(message, /エンチャント粉/);
  assert.equal(member.equip.weapon, worn);
  assert.deepEqual(game.storage.gear.map(g => g.uid).sort(), [items.r2, items.e1, items.uq1].map(g => g.uid).sort());
  assert.equal(game.storage.materials.enhancement_stone_fragment_1, 3);
  assert.equal(game.storage.materials.enhancement_stone_fragment_2, 1);
  assert.equal(game.storage.materials.enchant_powder, 4);
  assert.equal(game.storage.materials.slime_mat, 1);
});

test('対象がないときは在庫を変えずにエラー', () => {
  const { game } = setup();
  const before = structuredClone(game.storage);
  assert.throws(() => dismantleMany(data, game, { stars: [9], rarities: ['common'] }), /条件に合う装備/);
  assert.deepEqual(game.storage, before);
});

test('全件分解は強化・等級を問わず、保護中と装備中のUIDを除外し、確認後の対象変更を拒否する', () => {
  const { game, items } = setup();
  items.r2.locked = true;
  game.party[0].equip.weapon = structuredClone(items.c1);
  const all = { all: true };
  const targets = bulkDismantleTargets(data, game, all);
  assert.deepEqual(targets, [items.c1b, items.u1, items.c2, items.e1, items.uq1]);
  const expected = { ...bulkDismantleYield(data, targets), uids: targets.map(g => g.uid) };
  items.e1.locked = true;
  const before = structuredClone(game);
  assert.throws(() => dismantleMany(data, game, all, expected), /変わりました/);
  assert.deepEqual(game, before);
  items.e1.locked = false;
  dismantleMany(data, game, all, expected);
  assert.deepEqual(game.storage.gear, [items.c1, items.r2]);
  assert.deepEqual(game.party, before.party);
  assert.deepEqual(bulkDismantleTargets(data, game, all), []);
});
