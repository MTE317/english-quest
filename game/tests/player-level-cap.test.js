import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { computeStats, gainXp, levelCap, maxHp, maxMp, xpToNext } from '../js/character.js';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { battleRewards } from '../js/battle.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const party = () => createNewGame(data, defaultPartySpecs(data));

test('Lv98 crosses 99, Lv119 reaches 120, and excess XP is discarded', () => {
  const member = party().party[0];
  assert.equal(levelCap(data), 120);
  member.lv = 98;
  member.hp = maxHp(data, member) - 3;
  member.mp = maxMp(data, member) - 2;
  const initial = computeStats(data, member);
  assert.equal(gainXp(data, member, xpToNext(data, 98) + xpToNext(data, 99)), 2);
  assert.equal(member.lv, 100);
  const current = computeStats(data, member);
  assert.ok(current.str > initial.str);
  assert.equal(member.hp, maxHp(data, member) - 3);
  assert.equal(member.mp, maxMp(data, member) - 2);
  assert.equal(gainXp(data, member, 10 ** 9), 20);
  assert.equal(member.lv, 120);
  assert.equal(member.xp, 0);
  const last = party().party[0];
  last.lv = 119;
  last.hp = 0;
  assert.equal(gainXp(data, last, xpToNext(data, 119)), 1);
  assert.equal(last.hp, 0);
  assert.equal(gainXp(data, last, 1), 0);
  assert.equal(last.lv, 120);
  assert.equal(last.xp, 0);
});

test('existing levels are unchanged on load and a Lv120 member persists after saving', () => {
  const storage = new MemoryStorage();
  const source = party();
  Object.assign(source.party[0], { lv: 99, xp: 0 });
  Object.assign(source.party[1], { lv: 98, xp: 17 });
  const prior = new GameSession({ storage });
  prior.startNew(source);
  const loaded = new GameSession({ storage });
  normalizeSessionGame(data, loaded);
  assert.deepEqual(loaded.game.party.slice(0, 2).map(({ lv, xp }) => [lv, xp]), [[99, 0], [98, 17]]);
  assert.deepEqual(loaded.game.party.map(m => m.equip), source.party.map(m => m.equip));
  loaded.update(game => gainXp(data, game.party[0], 10 ** 9));
  const reopened = new GameSession({ storage });
  normalizeSessionGame(data, reopened);
  assert.equal(reopened.game.party[0].lv, 120);
  assert.equal(reopened.game.party[0].xp, 0);
  assert.deepEqual(reopened.game.party[0].equip, source.party[0].equip);
});

for (const rank of [10, 11, 12]) {
  test(`synthetic ★${rank} dungeon uses its own XP reduction boundary`, () => {
    const id = 'future-fixture';
    const future = { ...data, dungeons: new Map([[id, { rank }]]),
      balance: { ...data.balance, battle_formulas: { ...data.balance.battle_formulas, xp_per_enemy: '400' } } };
    const game = party();
    game.party.forEach((m, i) => { m.lv = rank * 10 + i; m.equip = {}; });
    // Values above the cap for ★12 deliberately exercise only the reward
    // function with hypothetical inputs; gainXp never permits those levels.
    const battle = { enemies: [{ monsterId: 'future-enemy', lv: rank * 10 + 4 }],
      allies: game.party.map(() => ({ statuses: {} })) };
    const control = battleRewards(future, game, battle, { dungeonId: id, dungeonXpRates: null });
    assert.ok(control.xp.every(x => x > 0));
    assert.deepEqual(battleRewards(future, game, battle, { dungeonId: id }).xp,
      control.xp.map((amount, i) => Math.round(amount * [1, .5, .25, .1, 0, 0][i])));
  });
}
