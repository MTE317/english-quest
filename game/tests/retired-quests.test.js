import { readLegacyRulesJson } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCsv } from '../js/data.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession, LEGACY_SAVE_VERSION } from '../js/save.js';
import { SAVE_KEY } from '../js/storage.js';
import { createBattle, makeEnemy } from '../js/battle.js';
import { MemoryStorage, readCsv, readJson } from './helpers.js';

const data = buildGameData(Object.fromEntries(Object.entries(GAME_FILES).map(([key, name]) =>
  [key, name.endsWith('.json') ? readLegacyRulesJson(name) : readCsv(name).rows])));
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const rewards = game => structuredClone({ gold: game.gold, points: game.rankPoints,
  materials: game.storage.materials, retired: game.retiredQuestChains });

test('旧ローダーが必須CSVを取得しても空の一覧として読み込める', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    try { return new Response(await readFile(new URL(url)), { status: 200 }); }
    catch (error) {
      if (error.code === 'ENOENT') return new Response('', { status: 404 });
      throw error;
    }
  });
  const result = await loadCsv('quest_chains.csv');
  assert.deepEqual(result.header, ['id', 'star', 'title', 'steps', 'reward']);
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.errors, []);
  assert.equal(GAME_FILES.questChains, undefined);
  assert.equal(data.questChains, undefined);
});

test('新規ゲームの再読込では旧依頼の報酬や履歴を追加しない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  const before = rewards(session.game);
  for (let i = 0; i < 3; i++) {
    session.load();
    normalizeGame(data, session.game, session.run);
    session.save();
    assert.deepEqual(rewards(session.game), before);
  }
});

test('旧24依頼の未受領・受領済み・途中進行は保存と再読込をまたいで一度だけ精算する', () => {
  for (const claimed of [false, true]) for (const completed of [false, true]) {
    const storage = new MemoryStorage();
    const session = new GameSession({ storage });
    const game = fresh();
    game.chains = Object.fromEntries(Array.from({ length: 24 }, (_, i) => {
      const rank = Math.floor(i / 2) + 1;
      return [`chain_${String(rank).padStart(2, '0')}_${i % 2 + 1}`,
        { step: completed ? (rank <= 4 ? 3 : rank <= 8 ? 4 : 5) : 2, claimed, progress: 0 }];
    }));
    session.startNew(game);
    normalizeGame(data, session.game);
    session.save();
    const settled = rewards(session.game);
    assert.equal(Object.keys(settled.retired).length, 24);
    assert.equal(session.game.chains, undefined);
    assert.equal(settled.gold > game.gold, !claimed);
    for (let i = 0; i < 3; i++) {
      session.load();
      normalizeGame(data, session.game);
      session.save();
      assert.deepEqual(rewards(session.game), settled);
    }
  }
});

test('旧遠征の現在値と復元元を精算し、全滅では遠征中の進行分だけを巻き戻す', () => {
  const storage = new MemoryStorage();
  const setup = new GameSession({ storage });
  const game = fresh();
  game.chains = { chain_01_1: { step: 2, progress: 0 } };
  setup.startNew(game);
  setup.enterDungeon({ dungeonId: 'mossy_cave' });

  // 前の戦闘で進んだ依頼と、次の戦闘開始時点を含む、旧版の保存済みチェックポイント。
  const payload = JSON.parse(storage.getItem(SAVE_KEY));
  payload.version = 2;
  payload.game.chains.chain_01_1.step = 3;
  payload.run.floor = 2;
  payload.run.battlesDone = 1;
  payload.run.battle = createBattle(data, payload.game, { enemies: [makeEnemy(data, 'slime')], seed: 42 });
  const raw = JSON.stringify(payload);
  storage.setItem(SAVE_KEY, raw);
  const battle = JSON.parse(raw).run.battle;

  const session = new GameSession({ storage });
  assert.equal(session.state.version, LEGACY_SAVE_VERSION);
  assert.equal(session.game.chains.chain_01_1.step, 3);
  assert.equal(session.run.snapshot.chains.chain_01_1.step, 2);
  normalizeGame(data, session.game, session.run);
  assert.deepEqual(session.run.battle, battle);
  assert.equal(session.game.chains, undefined);
  assert.equal(session.run.snapshot.chains, undefined);
  const current = rewards(session.game), snapshot = rewards(session.run.snapshot);
  assert.ok(current.gold > snapshot.gold);
  assert.ok(current.points > snapshot.points);
  assert.equal(current.retired.chain_01_1.step, 3);
  assert.equal(snapshot.retired.chain_01_1.step, 2);

  // 旧戦闘中の通常保存は拒否される。再読込時は同じ精算額になり、二重受領しない。
  assert.equal(session.save(), false);
  assert.equal(storage.getItem(SAVE_KEY), raw);
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assert.deepEqual(resumed.run.battle, battle);
  assert.deepEqual(rewards(resumed.game), current);
  assert.deepEqual(rewards(resumed.run.snapshot), snapshot);
  resumed.endBattle(); // 戦闘を終えたチェックポイントでは、適用済みの精算を保存する。
  const finished = new GameSession({ storage });
  normalizeGame(data, finished.game, finished.run);
  assert.deepEqual(rewards(finished.game), current);
  assert.deepEqual(rewards(finished.run.snapshot), snapshot);

  finished.wipe();
  const town = new GameSession({ storage });
  normalizeGame(data, town.game);
  assert.equal(town.run, null);
  assert.deepEqual(rewards(town.game), snapshot);
});
