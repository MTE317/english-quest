import assert from 'node:assert/strict';
import test from 'node:test';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { cureAtTemple, cureCost } from '../js/temple.js';
import { revive, reviveCost, stayInn } from '../js/town.js';
import { townRecoveryQuote } from '../js/town-recovery.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();

test('複数人の復活・治療と消耗分の宿代を実取引と同じ額で表示する', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  game.party[0].hp = 0;
  game.party[1].hp = 0;
  game.party[1].lv = 7;
  game.party[1].persist = ['petrify'];
  game.party[2].mp = maxMp(data, game.party[2]) - 1;
  game.gold = 100;
  const snapshot = structuredClone(game);
  const q = townRecoveryQuote(data, game);
  assert.deepEqual(game, snapshot);
  assert.equal(q.down, 2);
  assert.equal(q.afflicted, 1);
  assert.equal(q.revival, reviveCost(data, game.party[0]) + reviveCost(data, game.party[1]));
  assert.equal(q.treatment, cureCost(data, game));
  assert.equal(q.lodging, data.economy.get(1).inn_cheap);
  assert.equal(q.shortfall, q.total - 100);
  const trial = structuredClone(game);
  trial.gold = q.total;
  revive(data, trial, 0);
  revive(data, trial, 1);
  cureAtTemple(data, trial, trial.party[1]);
  stayInn(data, trial, false);
  assert.equal(trial.gold, 0);
  assert.deepEqual(townRecoveryQuote(data, trial),
    { down: 0, afflicted: 0, revival: 0, treatment: 0, lodging: 0, total: 0, shortfall: 0 });
});

test('死者だけなら宿を二重計上せず、生存者の実HP・MP消耗だけを判定する', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  for (const m of game.party) {
    m.hp = maxHp(data, m); m.mp = maxMp(data, m);
  }
  game.party[0].hp = 0;
  game.party[0].mp = 0;
  assert.equal(townRecoveryQuote(data, game).lodging, 0);
  game.party[1].hp -= 1;
  assert.ok(townRecoveryQuote(data, game).lodging > 0);
});
