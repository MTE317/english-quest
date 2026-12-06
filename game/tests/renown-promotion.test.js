import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { checkRankUp, nextRankStatus } from '../js/town.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, resolveLoot, returnToTown } from '../js/dungeon.js';

const data = realGameData({ world: true });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('E+からSまで閾値未満では止まり、到達時は学習・素材・試験なしで昇格する', () => {
  const thresholds = [0, 200, 1200, 2500, 8000, 18000, 32000, 50000, 80000, 125000, 200000];
  assert.deepEqual(data.ranks.map(r => r.pointsRequired), thresholds);
  for (let i = 1; i < data.ranks.length; i++) {
    const g = fresh(), target = data.ranks[i];
    g.rank = data.ranks[i - 1].id;
    g.storage.materials = {};
    g.chants = { records: {} };
    delete g.examsPassed;
    delete g.promotionOfferings;
    g.rankPoints = thresholds[i] - 1;
    assert.equal(checkRankUp(data, g).length, 0, target.id);
    assert.equal(nextRankStatus(data, g).needs.length, 1);
    g.rankPoints++;
    const before = structuredClone(g);
    assert.equal(checkRankUp(data, g).length, 1, target.id);
    assert.deepEqual(g, { ...before, rank: target.id }, '昇格はランクだけを変更する');
    assert.deepEqual(checkRankUp(data, g), [], '再判定で二重昇格しない');
  }
});

test('試験待ちの旧セーブは名声に応じて複数段階上がり、再読込で素材・学習記録・施設を保持する', () => {
  const g = fresh();
  g.rank = 'E+'; g.rankPoints = 80000;
  g.storage.materials = { fort_bandit_mat: 2, slime_mat: 9 };
  g.examsPassed = ['D']; g.promotionOfferings = { C: true };
  g.chants = { records: { old_phrase: { stage: 'learned' } } };
  const storage = new MemoryStorage(), s = new GameSession({ storage });
  s.startNew(g);
  normalizeGame(data, s.game);
  const before = structuredClone(s.game);
  assert.equal(checkRankUp(data, s.game).length, 7);
  assert.deepEqual(s.game, { ...before, rank: 'A' });
  s.save();
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game);
  assert.deepEqual(checkRankUp(data, resumed.game), []);
  assert.deepEqual(resumed.game, s.game);
  resumed.game.rankPoints = 200000;
  assert.equal(checkRankUp(data, resumed.game).length, 2);
  assert.equal(resumed.game.rank, 'S');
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

test('初踏破でDに昇格し、安全な帰還では保持、全滅では遠征前の名声とランクに戻る', () => {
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
    assert.equal(s.game.rank, 'D');
    assert.equal(s.game.rankPoints, 1200);
    if (wipe) s.wipe(); else returnToTown(data, s, 'return_feather');
    assert.equal(s.game.rank, wipe ? 'E+' : 'D');
    assert.equal(s.game.rankPoints, wipe ? 1150 : 1200);
    const resumed = new GameSession({ storage: s.store.storage });
    assert.equal(resumed.game.rank, s.game.rank);
  }
});
