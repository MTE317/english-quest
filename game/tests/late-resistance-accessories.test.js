import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { commonAffixV2Candidates, isResistanceAffix } from '../js/affix-rulebook-v2.js';
import { gearDef } from '../js/character.js';
import { parseAmounts } from '../js/csv.js';
import { gearDropPool } from '../js/gear-drop-rules.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { rollStrongEnemyGear } from '../js/loot.js';
import { canCraft, craft, craftAccess, enchant, enchantFamilies } from '../js/workshop.js';
import { installWorldEnemyRedesign } from '../js/world-enemy-redesign.js';
import { exitChoices } from '../js/world-journey.js';
import { readJson } from './helpers.js';

const data = installWorldEnemyRedesign(loadData({ worldLayout: 'map5' }), readJson('world_enemy_redesign.json'));
const rows = [...data.armorEquipment.definitions.values()].filter(def => def.fixedResistanceOnly && def.star >= 3);
const fresh = () => createNewGame(data, defaultPartySpecs(data));

function earlierMaterialSupplies(star, season) {
  const { startStone, nodes, stones } = data.worldRoutes;
  const nodeByKey = new Map(nodes.map(node => [node.key, node]));
  const stoneById = new Map(stones.map(stone => [stone.id, stone]));
  const earlier = nodes.filter(node => !node.pending && node.rank < star);
  const game = { cleared: Object.fromEntries(earlier.map(node => [node.id, 1])) };
  const queue = [startStone], visited = new Set(), materials = new Set();
  while (queue.length) {
    const key = queue.shift();
    if (visited.has(key)) continue;
    const node = nodeByKey.get(key);
    if (node && (node.rank >= star || node.pending || node.seasons?.length && !node.seasons.includes(season))) continue;
    visited.add(key);
    if (!node) {
      queue.push(...(stoneById.get(key)?.entries ?? []));
      continue;
    }
    for (const id of node.pool) {
      const monster = data.monsters.get(id);
      if (monster.season === 'all') materials.add(monster.materialCommon);
    }
    const exits = exitChoices(data, game, { dungeonId: node.id, bossDefeated: true }, season);
    queue.push(...exits.filter(exit => exit.open && exit.to).map(exit => exit.to));
  }
  return materials;
}

test('後半24種は固定耐性を一つ持ち、全12属性の更新品をカバーする', () => {
  assert.equal(rows.length, 24);
  assert.deepEqual([3, 4, 5, 6, 7].map(star => rows.filter(def => def.star === star).length), [6, 6, 5, 5, 2]);
  const elementIds = rows.flatMap(def => Object.keys(def.intrinsicEffects)).filter(id => id.startsWith('ELEM_RES:'));
  assert.deepEqual(new Set(elementIds), new Set([...data.elements.keys()].map(id => 'ELEM_RES:' + id)));
  for (const def of rows) {
    const values = Object.values(def.intrinsicEffects);
    assert.equal(values.length, 1, def.id);
    assert.ok(values[0] > 0 && values[0] < 100, def.id);
    assert.ok(Object.keys(def.uniquePool).every(id => !isResistanceAffix(id)));
    assert.ok(commonAffixV2Candidates(data, def).every(row => !isResistanceAffix(row.id)));
    assert.ok(!gearDropPool(data, def.star, 2, 1).accessory.includes(def));
  }
});

test('後半21レシピは工房Lvと同じ★で解放し、前段階に通年素材を確保できる', () => {
  const recipes = rows.filter(def => def.armorClassification === 'craft');
  assert.equal(recipes.length, 21);
  const supplies = new Map([3, 4, 5, 6, 7].map(star =>
    [star, data.seasons.map(season => earlierMaterialSupplies(star, season.id))]));
  for (const def of recipes) {
    const access = craftAccess(data, data.equipment.get(def.id), def.star);
    assert.equal(access.requiredLevel, def.star);
    assert.equal(access.unlocked, true);
    assert.equal(craftAccess(data, def, def.star - 1).unlocked, false);
    const game = fresh();
    game.gold = access.recipe.gold;
    game.facilities.workshop = access.requiredLevel;
    for (const { id, count } of parseAmounts(access.recipe.materials)) {
      const material = data.materials.get(id);
      assert.equal(material.kind, 'common', def.id);
      assert.ok(!material.season || material.season === 'all', def.id);
      assert.ok(supplies.get(def.star).every(set => set.has(id)), def.id);
      game.storage.materials[id] = count;
    }
    assert.ok(canCraft(data, game, def), def.id);
    craft(data, game, def, rngFor(18));
    const gear = game.storage.gear.at(-1);
    assert.equal(gearDef(data, gear), def);
    assert.equal(game.gold, 0);
    assert.ok(Object.keys(gear.affixes).every(id => !isResistanceAffix(id)), def.id);
  }
});

test('後半の強敵固有3種は対応する★の報酬として落ち、素材再付与で固定耐性を維持する', () => {
  const unique = rows.filter(def => def.unique);
  assert.equal(unique.length, 3);
  for (const def of unique) {
    const placements = [...data.armorEquipment.drops].filter(([, table]) =>
      table.candidates.some(([id]) => id === def.id));
    assert.equal(placements.length, 1, def.id);
    const [[monsterId, table]] = placements;
    assert.ok(data.worldRoutes.nodes.some(node => node.rank === def.star &&
      (node.bounties.some(bounty => bounty.id === monsterId) ||
        Object.values(node.fixedBattles).some(fight => fight.boss === monsterId))), def.id);
    assert.equal(craftAccess(data, def, 11), null);
    const game = fresh();
    const sequence = [table.total - 1e-8, .9999];
    const [gear] = rollStrongEnemyGear(data, game, { monsterId }, () => sequence.shift() ?? .5, 2, 1);
    assert.equal(gear?.id, def.id);
    assert.ok(Object.keys(gear.affixes).every(id => !isResistanceAffix(id)), def.id);
    const material = data.materials.get('essence_life_1');
    assert.ok(enchantFamilies(data, def, material).length, def.id);
    game.gold = 1e6;
    game.storage.materials = { enchant_powder: 100, [material.id]: 1 };
    enchant(data, game, gear, material.id, rngFor(9));
    assert.deepEqual(gearDef(data, gear).intrinsicEffects, def.intrinsicEffects);
    assert.ok(Object.keys(gear.affixes).every(id => !isResistanceAffix(id)), def.id);
  }
});
