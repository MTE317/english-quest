import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { checkRankUp, nextRankStatus } from '../js/town.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, resolveLoot, returnToTown } from '../js/dungeon.js';

const data = realGameData({ world: true });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('旧名声の大小に関わらず昇格処理は無効', () => {
  const g = fresh();
  for (const points of [0, 200, 1200, 200000, 999999]) {
    g.rankPoints = points;
    const before = structuredClone(g);
    assert.deepEqual(checkRankUp(data, g), []);
    assert.equal(nextRankStatus(data, g), null);
    assert.deepEqual(g, before);
  }
});

test('旧検証の保存データは昇格せず、再読込で素材・学習記録・施設を保持する', () => {
  const g = fresh();
  g.rank = 'E+'; g.rankPoints = 80000;
  g.storage.materials = { fort_bandit_mat: 2, slime_mat: 9 };
  g.examsPassed = ['D']; g.promotionOfferings = { C: true };
  g.chants = { records: { old_phrase: { stage: 'learned' } } };
  const storage = new MemoryStorage(), s = new GameSession({ storage });
  s.startNew(g);
  normalizeGame(data, s.game);
  const before = structuredClone(s.game);
  assert.deepEqual(checkRankUp(data, s.game), []);
  assert.deepEqual(s.game, before);
  s.save();
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game);
  assert.deepEqual(checkRankUp(data, resumed.game), []);
  assert.deepEqual(resumed.game, s.game);
  resumed.game.rankPoints = 200000;
  assert.deepEqual(checkRankUp(data, resumed.game), []);
  assert.equal(resumed.game.rank, 'E+');
  assert.equal(nextRankStatus(data, resumed.game), null);
  assert.equal(resumed.game.rankPoints, 200000);
});

test('すでに高いランクの旧セーブは名声が不足していても降格しない', () => {
  const g = fresh(); g.rank = 'A'; g.rankPoints = 0;
  normalizeGame(data, g);
  assert.deepEqual(checkRankUp(data, g), []);
  assert.equal(g.rank, 'A');
});

test('昇格素材の列を廃止しても融資の基準★を保持する', () => {
  assert.deepEqual(data.ranks.map(r => r.maxDungeonRank), [1, 1, 2, 3, 4, 5, 7, 8, 10, 11, 12]);
});

test('初踏破と帰還・全滅では名声・ランクを更新しない', () => {
  for (const wipe of [false, true]) {
    const s = new GameSession({ storage: new MemoryStorage() });
    const g = fresh(); g.rank = 'E+'; g.rankPoints = 1150;
    s.startNew(g);
    startRun(data, s, { dungeonId: 'world_a', stoneId: '00', quizState: null, seed: 3 });
    for (let i = 0; i < 3; i++) {
      if (!s.run.battle) startNextBattle(data, s);
      s.run.battle.enemies.forEach(e => { e.hp = 0; });
      s.run.battle.result = 'win'; afterBattle(data, s);
      while (s.run.state === 'loot') resolveLoot(data, s, null);
    }
    assert.equal(s.game.rank, 'E+');
    assert.equal(s.game.rankPoints, 1150);
    if (wipe) s.wipe(); else returnToTown(data, s, 'return_feather');
    assert.equal(s.game.rank, 'E+');
    assert.equal(s.game.rankPoints, 1150);
    const resumed = new GameSession({ storage: s.store.storage });
    assert.equal(resumed.game.rank, s.game.rank);
  }
});
