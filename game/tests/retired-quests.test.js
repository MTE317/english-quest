import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCsv } from '../js/data.js';
import { GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY } from '../js/storage.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const retired = {
  chains: { chain_01_1: { step: 3 }, chain_02_1: { step: 2, claimed: true } },
  retiredQuestChains: { chain_03_1: { settlement: { gold: 5000 } } },
  questRetirementVersion: 1,
  quests: [{ type: 'hunt', depositPaid: 1000 }],
  board: [{ rewardGold: 10000 }], specialQuest: { depositPaid: 500 },
  questBoardByArea: { old: [] }, questBoardUsed: [], questBoardArea: 'old',
  explorationStories: { old: { claimed: false } }, loan: 111, overdue: 200,
};
function inject(game) {
  Object.assign(game, structuredClone(retired));
  game.worldJourney.archivedQuests = [{ depositPaid: 500 }];
}
function assertClean(game) {
  for (const key of Object.keys(retired)) assert.equal(Object.hasOwn(game, key), false, key);
  assert.equal(Object.hasOwn(game.worldJourney, 'archivedQuests'), false);
}
const rewards = game => structuredClone({gold: game.gold, materials: game.storage.materials,
  gear: game.storage.gear, items: game.items, notices: game.notices});

test('旧ブラウザー用の空CSVは維持するが、現在のゲームローダーとマスターは依頼を持たない', async t => {
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(new URL(url)), { status: 200 }));
  const result = await loadCsv('quest_chains.csv');
  assert.deepEqual(result.header, ['id', 'star', 'title', 'steps', 'reward']);
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.errors, []);
  assert.equal(GAME_FILES.questChains, undefined);
  assert.equal(data.questChains, undefined);
  assert.equal(data.ranks.length, 0);
});

test('公開データの新規・旧依頼の混入時の町セーブ：補償なし、再読込後も廃止データを生成しない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  assert.ok(session.startNew(fresh()));
  assertClean(session.game);
  const before = rewards(session.game);
  inject(session.game);
  assert.ok(session.save());
  for (let i = 0; i < 3; i++) {
    session.load();
    normalizeGame(data, session.game, session.run);
    assertClean(session.game);
    assert.deepEqual(rewards(session.game), before);
    assert.ok(session.save());
  }
});

test('公開データの戦闘中・復元元の廃止データを除去しても戦闘再開と学習履歴を保護する', () => {
  const storage = new MemoryStorage();
  const learning = JSON.stringify({v: 2, words: {word1: [1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY, learning);
  const setup = new GameSession({ storage });
  assert.ok(setup.startNew(fresh()));
  startRun(data, setup, { dungeonId: 'map1_grassland', stoneId: '00', seed: 192 });
  startNextBattle(data, setup);
  assert.ok(setup.run.battle);
  const battle = structuredClone(setup.run.battle);
  const current = rewards(setup.game), snapshot = rewards(setup.run.snapshot);
  inject(setup.game);
  inject(setup.run.snapshot);
  assert.ok(setup.save());
  const s = new GameSession({ storage });
  normalizeGame(data, s.game, s.run);
  assertClean(s.game);
  assertClean(s.run.snapshot);
  assert.deepEqual(rewards(s.game), current);
  assert.deepEqual(rewards(s.run.snapshot), snapshot);
  assert.deepEqual(s.run.battle, battle);
  assert.ok(s.save());
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assertClean(resumed.game);
  assertClean(resumed.run.snapshot);
  resumed.wipe(town => normalizeGame(data, town));
  assert.equal(resumed.run, null);
  const town = new GameSession({ storage });
  normalizeGame(data, town.game);
  assertClean(town.game);
  assert.equal(storage.getItem(LEARNING_KEY), learning);
});
