import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { sellPrice, sellGear } from '../js/town.js';
import { bulkSellTargets, bulkSellQuote, sellGearMany } from '../js/bulk-gear-selling.js';

const data = realGameData();
const filter = { stars: [1], rarities: ['common', 'uncommon'] };
function setup() {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.storage.gear = [];
  const add = (star, rarity, extra = {}) => {
    const def = [...data.equipment.values()].find(e => e.slot === 'weapon' && e.star === star);
    const gear = makeGear(game, def.id, { rarity });
    Object.assign(gear, extra);
    game.storage.gear.push(gear);
    return gear;
  };
  const a = add(1, 'common'), b = add(1, 'uncommon'), high = add(2, 'common'),
    rare = add(1, 'rare'), enhanced = add(1, 'common', { enh: 2 }),
    locked = add(1, 'common', { locked: true });
  return { game, a, b, high, rare, enhanced, locked };
}
test('★・レアリティで選び、強化済み・ロック・装備中を保護する', () => {
  const { game, a, b, enhanced } = setup();
  assert.deepEqual(bulkSellTargets(data, game, filter), [a, b]);
  assert.deepEqual(bulkSellTargets(data, game, { ...filter, includeEnhanced: true }), [a, b, enhanced]);
  assert.deepEqual(bulkSellTargets(data, game, { ...filter, stars: [] }), []);
  assert.deepEqual(bulkSellTargets(data, game, { ...filter, rarities: [] }), []);
  game.party[0].equip.weapon = a;
  assert.deepEqual(bulkSellTargets(data, game, filter), [b]);
});
test('一括売却は単品売却の合計と一致し、他の所持品を維持する', () => {
  const { game, a, b, high, rare, enhanced, locked } = setup();
  const expected = sellPrice(data, a) + sellPrice(data, b);
  const single = structuredClone(game);
  sellGear(data, single, a.uid); sellGear(data, single, b.uid);
  const quote = bulkSellQuote(data, bulkSellTargets(data, game, filter));
  assert.equal(quote.total, expected);
  assert.equal(quote.count, 2);
  const result = sellGearMany(data, game, filter, quote);
  assert.equal(result.total, expected);
  assert.equal(game.gold, single.gold);
  assert.deepEqual(game.storage.gear, [high, rare, enhanced, locked]);
  assert.deepEqual(game.storage.materials, single.storage.materials);
  assert.deepEqual(game.items, single.items);
  const after = structuredClone(game);
  assert.throws(() => sellGearMany(data, game, filter, quote));
  assert.deepEqual(game, after);
});
test('見積もり後に対象が変わったら売却しない', () => {
  const { game, a } = setup();
  const quote = bulkSellQuote(data, bulkSellTargets(data, game, filter));
  a.enh = 1;
  const before = structuredClone(game);
  assert.throws(() => sellGearMany(data, game, filter, quote), /変わりました/);
  assert.deepEqual(game, before);
  const current = bulkSellQuote(data, bulkSellTargets(data, game, filter));
  assert.throws(() => sellGearMany(data, game, filter, { ...current, total: current.total + 1 }));
  assert.deepEqual(game, before);
});
