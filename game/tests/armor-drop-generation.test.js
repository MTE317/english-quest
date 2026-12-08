import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { makeEnemy } from '../js/battle.js';
import { gearDef } from '../js/character.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { gearDropPool, gearDropProfile, pickGearDefinition } from '../js/gear-drop-rules.js';
import { ARMOR_DEFINITION_V1 } from '../js/individual-equipment.js';
import { rollBattleLoot, rollStrongEnemyGear } from '../js/loot.js';

const data = loadData({ worldLayout: 'map5' });
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const armorGeneration = ARMOR_DEFINITION_V1;
const affixGeneration = 2;
const definitions = data.armorEquipment.definitions;
const known = def => definitions.get(def.id) === def;
const sequence = (...draws) => () => draws.shift() ?? .1;

test('公開★1〜7で通常防具14種のみを使う。部位抽選と武器／盾の候補を変えない', () => {
  for (let star = 1; star <= 12; star++) {
    const old = gearDropPool(data, star, affixGeneration);
    const modern = gearDropPool(data, star, affixGeneration, armorGeneration);
    assert.deepEqual(modern.weapon, old.weapon);
    assert.deepEqual(modern.shield, old.shield);
    if (star > 7) {
      assert.deepEqual(modern, old, '未公開の★は旧候補のまま');
      continue;
    }
    const all = [...modern.armor, ...modern.cloak, ...modern.accessory];
    assert.deepEqual([modern.armor.length, modern.cloak.length, modern.accessory.length], [9, 1, 4], `★${star}`);
    assert.equal(new Set(all.map(def => def.id)).size, 14);
    assert.ok(all.every(def => known(def) && def.star === star && def.armorStatus === 'public' && def.armorClassification === 'generic'));
    assert.equal(new Set(modern.accessory.map(def => def.kind)).size, 4);
    for (const id of ['map1_grassland', 'map1_well', 'map1_old_road']) {
      const profile = gearDropProfile(id);
      let last = 0;
      for (const [kind, weight] of Object.entries(profile)) {
        for (const draw of [(last + .001)/100, (last + weight - .001)/100]) {
          const p = pickGearDefinition(data, modern, profile, sequence(draw, .2, .2, .2), 1);
          const group = ['head', 'body', 'arm'].includes(p.slot) ? 'armor' : p.slot;
          assert.equal(group, kind, id);
          assert.equal(known(p), ['armor','accessory','cloak'].includes(kind));
        }
        last += weight;
      }
    }
  }
});

test('開始時の遠征世代で新規通常ドロップの定義を固定し、個数・G・素材は同条件で保持する', () => {
  const dungeonId = 'map1_grassland';
  function run(ruleSnapshot) {
    const game = fresh();
    game.armorRulesGeneration = armorGeneration; // 保存済み遠征の値と町の値が異なるケース
    const enemy = makeEnemy(data, 'map1_carabus', { lv: 1, dungeonId });
    const rng = sequence(.1, .98, .98, .8, .5, .2, .2, .2);
    return rollBattleLoot(data, game, dungeonId, 1, [enemy], rng, { affixGeneration, ruleSnapshot });
  }
  const old = run({});
  const oldExplicit = run({ armorRulesGeneration: 0 });
  const modern = run({ armorRulesGeneration: armorGeneration });
  assert.deepEqual(old, oldExplicit);
  assert.equal(old.gear.length, 1);
  assert.equal(modern.gear.length, 1);
  assert.equal(old.gear[0].armorRulesGeneration, undefined);
  assert.equal(modern.gear[0].armorRulesGeneration, armorGeneration);
  assert.equal(gearDef(data, modern.gear[0]), definitions.get(modern.gear[0].id));
  assert.equal(modern.gear[0].effectSchema, 2);
  assert.deepEqual([old.gold, old.materials], [modern.gold, modern.materials]);
});

test('強敵の固有抽選は既存の絶対率を維持し、対応する新防具を生成する', () => {
  const drops = data.armorEquipment.drops;
  assert.equal(drops.size, 11);
  for (const [monsterId, table] of drops) {
    const existing = data.individualEquipment.drops.get(monsterId);
    const sum = table.candidates.reduce((a, row) => a + row[1], 0);
    let cumulative = 0;
    for (const [id, weight] of table.candidates) {
      const priorId = id.replace(/^affinity_/, '');
      const original = existing?.candidates.find(row => row[0] === priorId);
      const added = !original;
      if (added) {
        const standardResistanceAccessory = definitions.get(id)?.fixedResistanceOnly;
        const chance = standardResistanceAccessory || !existing?.total ? .12 : .195;
        assert.ok(Math.abs(table.total * weight / sum - chance) < 1e-10, id);
      } else {
        const originalSum = existing.candidates.reduce((a, row) => a + row[1], 0);
        assert.ok(Math.abs(table.total * weight / sum - existing.total * original[1] / originalSum) < 1e-10, id);
      }
      const targets = [cumulative + .001, cumulative + weight - .001];
      for (const draw of targets) {
        const game = fresh();
        const loot = rollStrongEnemyGear(data, game, { monsterId }, sequence(table.total - 1e-8, draw/sum), affixGeneration, armorGeneration);
        assert.equal(loot.length, 1, monsterId);
        assert.equal(loot[0].id, id);
        assert.equal(loot[0].effectSchema, 2);
        const namedArmor = definitions.get(id)?.armorStatus === 'public';
        assert.equal(loot[0].armorRulesGeneration, namedArmor ? armorGeneration : undefined);
        if (namedArmor) {
          const def = gearDef(data, loot[0]);
          assert.ok(known(def));
          assert.equal(def.armorStatus, 'public');
          assert.ok(Object.keys(loot[0].affixes).every(k => Object.hasOwn(def.uniquePool, k)));
        }
      }
      cumulative += weight;
    }
    const roll = sequence(table.total);
    assert.deepEqual(rollStrongEnemyGear(data, fresh(), { monsterId }, roll, affixGeneration, armorGeneration), []);
    assert.deepEqual(rollStrongEnemyGear(data, fresh(), { monsterId }, sequence(.1, .99), affixGeneration).map(loot => loot.id),
      existing?.total ? [existing.candidates.at(-1)[0]] : []);
  }
});

test('同じ確率で開始世代に対応した固有装備を落とす', () => {
  const knownArmor = [...data.individualEquipment.drops].flatMap(([monsterId, table]) =>
    table.candidates.filter(([id]) => definitions.get(id)?.armorStatus === 'public').map(([id]) => [monsterId, id, table.total]));
  assert.equal(knownArmor.length, 7);
  for (const [monsterId, id, chance] of knownArmor) {
    const game = fresh();
    const e = { monsterId, boss: true };
    const old = rollStrongEnemyGear(data, game, e, sequence(chance - .001), affixGeneration, 0);
    const modern = rollStrongEnemyGear(data, game, e, sequence(chance - .001), affixGeneration, armorGeneration);
    assert.deepEqual(old.map(gear => gear.id), [id]);
    const updated = definitions.get('affinity_' + id) ?? definitions.get(id);
    assert.deepEqual(modern.map(gear => gear.id), [updated.id]);
    assert.notEqual(modern[0].uid, old[0].uid);
    assert.equal(old[0].armorRulesGeneration, undefined);
    assert.equal(modern[0].armorRulesGeneration, armorGeneration);
    assert.equal(gearDef(data, modern[0]), updated);
    assert.notEqual(gearDef(data, old[0]), definitions.get(id));
    const modernTotal = data.armorEquipment.drops.get(monsterId)?.total ?? chance;
    assert.deepEqual(rollStrongEnemyGear(data, game, e, sequence(chance), affixGeneration, 0), []);
    assert.deepEqual(rollStrongEnemyGear(data, game, e, sequence(modernTotal), affixGeneration, armorGeneration), []);
  }
});

test('中ボスはボスフラグなしでも強敵表を使い、旧遠征の同じ討伐は新しい固有装備を生成しない', () => {
  const dungeonId = 'map2_forest_king_gate', monsterId = 'map2_gate_bulk';
  for (const generation of [0, armorGeneration]) {
    const game = fresh();
    game.armorRulesGeneration = armorGeneration;
    const enemy = makeEnemy(data, monsterId, { lv: 11, dungeonId, boss: false });
    enemy.boss = false; // 強敵表が戦闘フラグに依存しないことを独立して試す。
    const result = rollBattleLoot(data, game, dungeonId, 1, [enemy], () => .05, {
      affixGeneration,
      ruleSnapshot: {armorRulesGeneration:generation},
    });
    assert.deepEqual(result.gear.filter(gear => gear.rarity === 'unique').map(gear => [gear.id, gear.armorRulesGeneration]),
      generation ? [['affinity_u_bulk_bark', armorGeneration]] : []);
  }
});
