import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dataPath } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { worldEntries } from '../js/world-journey.js';

test('ブラウザのデータ読込経路で新地図を標準にし、旧遠征の定義も読み込む', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const file = new URL(url).pathname.split('/').at(-1);
    try { return new Response(await readFile(dataPath(file), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return new Response(null, { status: 404 }); }
  });
  const data = await loadGameData();
  assert.equal(data.worldRoutes.version, 2);
  assert.equal(data.worldRoutes.layout, 'map1');
  assert.equal(data.previousWorldRoutes.version, 2);
  assert.equal(data.legacyWorldRoutes.version, 1);
  assert.ok(data.dungeons.has('world_a'));
  const game = createNewGame(data, defaultPartySpecs(data));
  assert.deepEqual(worldEntries(data, game).map(node => node.id), ['map1_grassland']);
  assert.equal(game.items.return_feather, undefined);
});
