import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dataPath } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { itemShopStock, buyItem } from '../js/town.js';
import { availableAlchemyRecipes } from '../verification/legacy-adventure-v3/workshop.js';
import { worldEntries } from '../js/world-journey.js';

test('ブラウザの読込経路で現行地図と帰還の羽の初期配布・店売りを確認する', async t => {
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
  assert.equal(itemShopStock(data,game).find(({item})=>item.id==='return_feather').price,5000);
  assert.equal(availableAlchemyRecipes(data,game).some(row=>row.result==='return_feather'),false);
  game.storage.materials={enhancement_stone_star_1:1,equipment_stone_sword:1};
  game.gold=4999;assert.throws(()=>buyItem(data,game,'return_feather'),/お金/);
  game.gold++;assert.equal(buyItem(data,game,'return_feather'),1);
  assert.equal(game.gold,0);assert.equal(game.items.return_feather,2);
  assert.deepEqual(game.storage.materials,{enhancement_stone_star_1:1,equipment_stone_sword:1});
  normalizeGame(data,game);assert.equal(game.items.return_feather,2);
  game.items.return_feather=9;game.gold=10000;
  assert.equal(buyItem(data,game,'return_feather',2),2);
  assert.equal(game.items.return_feather,11);assert.equal(game.gold,0);
});
