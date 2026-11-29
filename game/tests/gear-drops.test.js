import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, seededRng, readCsv } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy } from '../js/battle.js';
import { rollBattleLoot, averageEnemiesPerBattle, backpackSlots } from '../js/loot.js';

const data = realGameData({ world: true });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('装備は敵1体ごとに抽選し、1戦あたりの平均が gear_drops_per_battle になる', () => {
  const dt = data.dropTables.get('world_a');
  assert.ok(Number.isFinite(dt.gearPerBattle));
  assert.equal(averageEnemiesPerBattle(data, 'world_a', 1), 1.5);
  const rng = seededRng(11);
  const game = fresh();
  let total = 0; let two = 0;
  const battles = 3000;
  for (let i = 0; i < battles; i++) {
    // 実際の出現と同じく1体と2体の戦闘を半分ずつ
    const enemies = Array.from({ length: 1 + (i % 2) }, () => makeEnemy(data, 'slime'));
    const gear = rollBattleLoot(data, game, 'world_a', 1, enemies, rng).gear.length;
    total += gear;
    if (gear === 2) two += 1;
  }
  assert.ok(Math.abs(total / battles - dt.gearPerBattle) < 0.06, total / battles);
  assert.ok(two > battles * 0.1, '敵が2体の戦闘では2個落ちることがある');
});

test('列がない旧データでは、従来どおり1戦1回の抽選にする', () => {
  const d = structuredClone(data);
  const dt = d.dropTables.get('world_a');
  dt.gearPerBattle = null; dt.gearRate = 1;
  const enemies = [makeEnemy(d, 'slime'), makeEnemy(d, 'slime')];
  assert.equal(rollBattleLoot(d, fresh(), 'world_a', 1, enemies, () => 0.5).gear.length, 1);
  dt.gearRate = 0;
  assert.equal(rollBattleLoot(d, fresh(), 'world_a', 1, enemies, () => 0.5).gear.length, 0);
});

test('ボスは boss_gear_drop で確定し、エリートの上位品の出やすさはその敵のドロップだけに付く', () => {
  const d = structuredClone(data);
  const boss = { ...makeEnemy(d, 'slime'), boss: true };
  d.dropTables.get('world_a').gearPerBattle = 0;
  assert.equal(rollBattleLoot(d, fresh(), 'world_a', 1, [boss], seededRng(3)).gear.length, 1);
  // 確率1で全員が落とす時、エリートの敵の分だけ上位品が多い
  d.dropTables.get('world_a').gearPerBattle = 10;
  const high = gear => d.rarityTable.findIndex(r => r.id === gear.rarity) >= 2;
  const rng = seededRng(41); const game = fresh();
  let normal = 0; let elite = 0;
  for (let i = 0; i < 600; i++) {
    const [a, b] = rollBattleLoot(d, game, 'world_a', 1, [makeEnemy(d, 'slime'), makeEnemy(d, 'slime', { eliteId: 'elite' })], rng).gear;
    normal += Number(high(a)); elite += Number(high(b));
  }
  assert.ok(elite > normal * 1.2, { normal, elite });
});

test('バックパックの枚数は backpack.csv の値を使う（最初の段階は増やした値）', () => {
  const game = fresh();
  assert.equal(backpackSlots(data, game), Number(readCsv('backpack.csv').rows[0].slots));
  assert.ok(backpackSlots(data, game) >= 24);
});
