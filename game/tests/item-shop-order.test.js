import test from 'node:test';
import assert from 'node:assert/strict';
import { itemShopCategory, sortItemShopStock } from '../js/ui/item-shop-order.js';

const product = (id, effect, value, price, extra = {}) => ({
  item: { id, name: id, effect, value, ...extra }, price,
});

test('fixed shop order: category, comparable strength, actual cure breadth, price, stable ID', () => {
  const data = { statusEffects: new Map([
    ['poison', { cure: 'antidote・wide・universal' }],
    ['toxic', { cure: 'antidote・wide・universal' }],
    ['fear', { cure: 'single・wide・universal' }],
  ]) };
  const stock = [
    product('return', 'return_town', null, 5000),
    product('revive-high', 'revive_pct', 100, 10),
    product('mp-high', 'heal_mp', 120, 5),
    product('hp-all-pct', 'heal_hp_all_pct', 20, 20),
    product('hp-pct-high', 'heal_hp_pct', 30, 20),
    product('hp-high', 'heal_hp', 400, 5),
    product('hp-low-z', 'heal_hp', 150, 30),
    product('hp-low-b', 'heal_hp', 150, 20),
    product('hp-low-a', 'heal_hp', 150, 20),
    product('hp-all', 'heal_hp_all', 100, 5),
    product('hp-pct-low', 'heal_hp_pct', 10, 30),
    product('mp-low', 'heal_mp', 30, 10),
    product('universal', 'cure_status', null, 1, {valueText: 'all'}),
    product('wide', 'cure_status', null, 2),
    product('antidote', 'cure_status', null, 3, {valueText: 'poison'}),
    product('single', 'cure_status', null, 4),
    product('revive-low', 'revive_pct', 10, 100),
    product('inspect', 'inspect_weakness', 1, 200),
    product('buff', 'buff_str', 10, 300),
  ];
  const original = stock.map(({item}) => item.id);
  const expected = [
    'hp-low-a', 'hp-low-b', 'hp-low-z', 'hp-high', 'hp-pct-low', 'hp-pct-high', 'hp-all', 'hp-all-pct',
    'mp-low', 'mp-high', 'single', 'antidote', 'wide', 'universal', 'revive-low', 'revive-high', 'inspect', 'buff', 'return',
  ];
  const ids = entries => entries.map(({item}) => item.id);
  assert.deepEqual(ids(sortItemShopStock(data, stock)), expected);
  assert.deepEqual(ids(sortItemShopStock(data, [...stock].reverse())), expected);
  assert.deepEqual(ids(stock), original);
  assert.equal(itemShopCategory(stock.at(-1).item), 'other');
});

test('live public shop: ordering preserves stock and is independent of gold and ownership', async () => {
  const { loadLiveData } = await import('../verification/difficulty-design/live-data.mjs');
  const { itemShopStock } = await import('../js/town.js');
  const data = await loadLiveData();
  const stock = itemShopStock(data, {gold: 0, items: {}});
  const sorted = sortItemShopStock(data, stock);
  const ids = entries => entries.map(({item}) => item.id);
  const expected = [
    'potion', 'hi_potion', 'x_potion', 'elixir', 'grand_elixir', 'vital_s', 'vital_m', 'vital_l',
    'healing_incense', 'grand_incense', 'vital_all',
    'ether', 'hi_ether', 'x_ether', 'mana_s', 'mana_m', 'mana_l',
    'antidote', 'blood_salve', 'eye_drops', 'throat_drop', 'wake_herb', 'numb_remedy', 'courage_nut',
    'awaken_draught', 'purify_draught', 'clarity_draught', 'panacea',
    'revive_salts', 'hi_revive_salts', 'life_drop', 'reveal_talisman', 'smoke_ball', 'return_feather',
  ];
  assert.deepEqual(ids(sorted), expected);
  assert.deepEqual(new Set(sorted), new Set(stock));
  assert.deepEqual(ids(sortItemShopStock(data, itemShopStock(data, {gold: 999999, items: {potion: 10}}))), expected);
});
