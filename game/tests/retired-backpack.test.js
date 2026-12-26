import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY } from '../js/storage.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { addToBackpack } from '../js/loot.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('公開マスターには旧容量表がなく、旧比較用CSVだけを保持する', async () => {
  const manifest = JSON.parse(await readFile(new URL('../../data/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.includes('legacy/backpack.csv'), false);
  assert.deepEqual(data.backpackTiers, []);
  assert.equal(GAME_FILES.backpack, 'legacy/backpack.csv');
  assert.ok((await readFile(new URL('../../data/legacy/backpack.csv', import.meta.url), 'utf8')).length > 0);
  const game = fresh();
  assert.equal(Object.hasOwn(game, 'backpackTier'), false);
  game.backpackTier = 10;
  const before = structuredClone(game);
  delete before.backpackTier;
  normalizeGame(data, game);
  assert.deepEqual(game, before);
});

test('廃止済み容量段階を戦闘中の本体・復元元から除去し学習・取得戦利品を維持', () => {
  const storage = new MemoryStorage();
  const learning = '{"v":2,"words":{"word1":[1,2,3,4,1,0,1,1,1]}}';
  storage.setItem(LEARNING_KEY, learning);
  const setup = new GameSession({ storage });
  assert.ok(setup.startNew(fresh()));
  startRun(data, setup, { dungeonId: 'map1_grassland', stoneId: '00', seed: 192 });
  startNextBattle(data, setup);
  assert.ok(setup.run.battle);
  // 99個で容量制限されていた旧素材規則が復活しないこと。
  assert.deepEqual(addToBackpack(data, setup.game, setup.run.backpack, [
    { type: 'material', id: 'slime_mat', count: 250 },
  ]), []);
  const pack = structuredClone(setup.run.backpack);
  const battle = structuredClone(setup.run.battle);
  const snapshot = structuredClone(setup.run.snapshot.storage);
  setup.game.backpackTier = 1;
  setup.run.snapshot.backpackTier = 10;
  assert.ok(setup.save());
  const s = new GameSession({ storage });
  normalizeGame(data, s.game, s.run);
  assert.equal(Object.hasOwn(s.game, 'backpackTier'), false);
  assert.equal(Object.hasOwn(s.run.snapshot, 'backpackTier'), false);
  assert.deepEqual(s.run.backpack, pack);
  assert.deepEqual(s.run.battle, battle);
  assert.deepEqual(s.run.snapshot.storage, snapshot);
  assert.ok(s.save());
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assert.deepEqual(resumed.run.backpack, pack);
  assert.equal(Object.hasOwn(resumed.run.snapshot, 'backpackTier'), false);
  assert.equal(storage.getItem(LEARNING_KEY), learning);
});
