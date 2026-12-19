import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dataPath } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { itemShopStock } from '../js/town.js';
import { availableAlchemyRecipes, brew, canBrew } from '../js/workshop.js';
import { worldEntries } from '../js/world-journey.js';

test('ブラウザの読込経路で現行地図と帰還の羽の初期配布・調合を確認する', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const file = new URL(url).pathname.split('/').at(-1);
    try { return new Response(await readFile(dataPath(file), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return new Response(null, { status: 404 }); }
  });
  const data = await loadGameData();
  assert.equal(data.worldRoutes.version, 2);
  assert.equal(data.balance.loot_refresh.active,true);
  assert.equal(data.worldRoutes.layout, 'map1');
  assert.equal(data.currentWorldOnly,true);
  assert.equal(data.previousWorldRoutes,undefined);
  assert.equal(data.legacyWorldRoutes,undefined);
  assert.ok(!data.dungeons.has('world_a'));
  assert.ok(!data.dungeons.has('region1_a'));
  const game = createNewGame(data, defaultPartySpecs(data));
  assert.deepEqual(worldEntries(data, game).map(node => node.id), ['map1_grassland']);
  assert.equal(game.items.return_feather, 1);
  assert.ok(!itemShopStock(data, game).some(({ item }) => item.id === 'return_feather'));

  const recipe = availableAlchemyRecipes(data, game).find(row => row.result === 'return_feather');
  assert.ok(recipe);
  game.storage.materials = { mana_star_1: 4, mana_star_2: 3, essence_life_1: 1 };
  game.gold = 10_000;
  assert.equal(canBrew(data, game, recipe), false);
  game.storage.materials.mana_star_1++;
  game.gold = 9_999;
  assert.equal(canBrew(data, game, recipe), false);
  game.gold++;
  assert.equal(canBrew(data, game, recipe), true);
  brew(data, game, recipe);
  assert.equal(game.gold, 0);
  assert.deepEqual(game.storage.materials, { mana_star_2: 3, essence_life_1: 1 });
  normalizeGame(data, game);
  assert.equal(game.items.return_feather, 2);

  game.items.return_feather = 9;
  game.storage.materials.mana_star_1 = 10;
  game.gold = 20_000;
  brew(data, game, recipe);
  assert.equal(game.items.return_feather, 10);
  // 調合刷新の帰還の羽は10個を超えても作成可能（旧上限の撤廃）。
  assert.equal(data.balance.alchemy_v2.enabled,true);
  assert.equal(canBrew(data, game, recipe), true);
  brew(data,game,recipe);
  assert.equal(game.items.return_feather,11);
  assert.equal(game.gold,0);
  assert.equal(game.storage.materials.mana_star_1,undefined);
});
