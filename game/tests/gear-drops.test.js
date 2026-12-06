import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, seededRng, readCsv } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy } from '../js/battle.js';
import { rollBattleLoot, backpackSlots } from '../js/loot.js';

const data = realGameData({ world: true });
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const normal = (d = data) => makeEnemy(d, 'slime');
const count = (d, game, enemies, rng) => rollBattleLoot(d, game, 'world_a', 1, enemies, rng).gear.length;

test('通常ドロップは敵1体ごとに2〜3個。2体戦では組合せを過不足なく再現する', () => {
  const rng = seededRng(11), game = fresh();
  const seen = new Map([[4, 0], [5, 0], [6, 0]]);
  for (let i = 0; i < 1600; i++) {
    const n = count(data, game, [normal(), normal()], rng);
    assert.ok(seen.has(n), n);
    seen.set(n, seen.get(n) + 1);
  }
  for (const [n, expected] of [[4, .25], [5, .5], [6, .25]]) {
    assert.ok(Math.abs(seen.get(n) / 1600 - expected) < .055, JSON.stringify([...seen]));
  }
});

test('旧地図でも将来の抽選に旧確率列を使わず、通常敵ごとの境界を守る', () => {
  const d = structuredClone(data);
  const dt = d.dropTables.get('world_a');
  const enemies = [normal(d), normal(d)];
  for (const [gearPerBattle, gearRate] of [[null, 0], [null, 1], [10, 0]]) {
    Object.assign(dt, { gearPerBattle, gearRate });
    assert.equal(count(d, fresh(), enemies, () => 0), 4);
    assert.equal(count(d, fresh(), enemies, () => .999999), 6);
  }
});

test('通常敵の御供と各種強敵を区別し、固有装備を汎用品の個数の外に追加する', () => {
  const id = 'mossy_cave', bossId = data.dungeons.get(id).bossId;
  const boss = makeEnemy(data, bossId, { boss: true });
  const fixedUnique = [...data.equipment.values()].find(x => x.unique && x.source === bossId);
  assert.ok(fixedUnique && fixedUnique.dropRate > 0 && fixedUnique.dropRate < 1);
  for (const [roll, normalCount, strongCount] of [[0, 2, 5], [.999999, 3, 8]]) {
    for (const strong of [boss, { ...normal(), bounty: true }, { ...normal(), eliteId: 'elite' },
      { ...normal(), rewardProfile: { role: 'midboss' } }]) {
      const { gear } = rollBattleLoot(data, fresh(), id, 1, [normal(), strong, normal()], () => roll);
      const regular = gear.filter(x => !data.equipment.get(x.id).unique);
      const unique = gear.filter(x => data.equipment.get(x.id).unique);
      assert.equal(regular.length, 2 * normalCount + strongCount);
      assert.deepEqual(unique.map(x => x.id), strong === boss && roll === 0 ? [fixedUnique.id] : []);
      assert.equal(new Set(gear.map(g => g.uid)).size, gear.length);
    }
  }
});

test('バックパックの枚数は backpack.csv の値を使う（最初の段階は増やした値）', () => {
  const game = fresh();
  assert.equal(backpackSlots(data, game), Number(readCsv('backpack.csv').rows[0].slots));
  assert.ok(backpackSlots(data, game) >= 24);
});
