import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';
import { BattleSettlementSaveError, GameSession } from '../js/save.js';
import { SAVE_V4_KEY } from '../js/storage.js';
import { afterBattle, startNextBattle, startRun } from '../js/dungeon.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';

const data = await loadLiveData();
class SettlementStorage extends MemoryStorage {
  block = false;
  setItem(key, value) {
    if (this.block && key === SAVE_V4_KEY) {
      const { run } = JSON.parse(value);
      if (!run || run.battlesDone === 1) throw Error('QuotaExceededError');
    }
    super.setItem(key, value);
  }
}

function checkpoint(result) {
  const storage = new SettlementStorage(), session = new GameSession({storage, now: () => 192000});
  assert.ok(session.startNew(createNewGame(data, defaultPartySpecs(data))));
  startRun(data, session, {dungeonId:'map1_grassland', stoneId:'00', worldStoneId:'map_stone_origin', seed:192});
  startNextBattle(data, session);
  session.run.battle.result = result;
  if (result === 'win') for (const foe of session.run.battle.enemies) foe.hp = 0;
  assert.ok(session.save());
  return {storage, session};
}

for (const result of ['win', 'fled']) test(`${result}の精算だけ保存できないとき、画面内と再読込後の両方で同じ結果を1回だけ確定`, () => {
  const {storage, session} = checkpoint(result);
  const before = structuredClone(session.state);
  const persisted = storage.getItem(SAVE_V4_KEY);
  const control = checkpoint(result);
  const reference = afterBattle(data, control.session);
  storage.block = true;
  assert.throws(() => afterBattle(data, session), BattleSettlementSaveError);
  assert.deepEqual(session.state, before, '失敗後の戦闘、仲間、乱数、所持品を保持');
  assert.equal(storage.getItem(SAVE_V4_KEY), persisted);
  const reloaded = new GameSession({storage, now: () => 192000});
  assert.equal(reloaded.run.battle.result, result);
  assert.equal(reloaded.run.battlesDone, 0);
  storage.block = false;
  assert.deepEqual(afterBattle(data, reloaded), reference);
  const committed = new GameSession({storage, now: () => 192000});
  assert.equal(committed.run.battle, null);
  assert.equal(committed.run.battlesDone, 1);
  assert.deepEqual(committed.game, control.session.game, 'AP・討伐数・Gを1回だけ付与');
  assert.deepEqual(committed.run, new GameSession({storage:control.storage}).run, '戦利品UID・乱数・進行を1回だけ確定');
  assert.throws(() => afterBattle(data, committed), /まだ終わっていません/);
});

test('別画面が先に確定した勝利を重複して処理しない', () => {
  const {storage, session} = checkpoint('win');
  const otherTab = new GameSession({storage, now: () => 192000});
  afterBattle(data, otherTab);
  const committed = storage.getItem(SAVE_V4_KEY);
  assert.throws(() => afterBattle(data, session), BattleSettlementSaveError);
  assert.equal(session.run.battle.result, 'win');
  assert.equal(storage.getItem(SAVE_V4_KEY), committed);
});

test('全滅精算の保存を再試行しても、素材の端数を同じ結果で一度だけ確定する', () => {
  const {storage, session} = checkpoint('lose');
  const [common, firstOdd, secondOdd] = [...data.materials.keys()];
  session.run.snapshot.storage.materials[common] = 7;
  session.run.backpack.materials = { [common]: 6, [firstOdd]: 1, [secondOdd]: 1 };
  // この順の端数は、保存された種から持ち帰り・喪失が1回ずつ出る。
  session.run.rng = 3;
  session.game.gold += 123;
  for (const member of session.game.party) member.hp = 0;
  assert.ok(session.save());
  const before = structuredClone(session.state);
  const persisted = storage.getItem(SAVE_V4_KEY);

  storage.block = true;
  assert.throws(() => afterBattle(data, session), /敗北後の状態を保存できなかった/);
  assert.deepEqual(session.state, before);
  assert.equal(storage.getItem(SAVE_V4_KEY), persisted);

  storage.block = false;
  const reloaded = new GameSession({ storage });
  assert.equal(afterBattle(data, reloaded).wiped, true);
  const committed = new GameSession({ storage });
  assert.equal(committed.run, null);
  assert.equal(committed.game.gold, before.run.snapshot.gold);
  assert.equal(committed.game.storage.materials[common], 10);
  assert.equal(committed.game.storage.materials[firstOdd], 1);
  assert.equal(committed.game.storage.materials[secondOdd], undefined);
  assert.deepEqual(new GameSession({ storage }).game.storage, committed.game.storage);
});
