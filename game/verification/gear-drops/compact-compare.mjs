// Run against the checkout immediately before the quantity change:
// node game/verification/gear-drops/compact-compare.mjs /path/to/baseline-worktree
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadData, rngFor } from '../../../sim/balance.mjs';
import { makeEncounter } from '../../js/encounter.js';
import { rollBattleLoot } from '../../js/loot.js';
import { sellPrice } from '../../js/town.js';
import { bulkDismantleYield } from '../../js/workshop.js';

assert.ok(process.argv[2], 'Specify the baseline checkout directory');
const { rollBattleLoot: baselineLoot } = await import(pathToFileURL(resolve(process.argv[2], 'game/js/loot.js')));
const data = loadData({ worldLayout: 'map5' });
const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
assert.equal(nodes.length, 45);
const results = new Map();
const affixGeneration = data.equipmentRules.activeAffixGeneration;
const makeGame = () => ({ party: [], nextUid: 1, affixRulesGeneration: affixGeneration });
const rowFor = () => ({ normal: 0, unique: 0, resale: 0, powder: 0 });
function tally(row, gear) {
  for (const g of gear) {
    const def = data.equipment.get(g.id) ?? data.individualEquipment.definitions.get(g.id);
    assert.ok(def, g.id);
    row[def.unique ? 'unique' : 'normal']++;
    row.resale += sellPrice(data, g);
  }
  row.powder += bulkDismantleYield(data, gear).powder;
}
let battleCount = 0;
for (const node of nodes) {
  const floors = data.dungeonFloors.filter(r => r.dungeonId === node.id);
  const region = node.region ?? 1;
  if (!results.has(region)) results.set(region, { before: rowFor(), after: rowFor(), laps: 0 });
  const row = results.get(region);
  for (const [j, season] of data.seasons.entries()) for (let i = 0; i < 8; i++) {
    const seed = 57223 + 379 * Number(node.key) + 2917 * j + 9199 * i;
    const encounters = rngFor(seed), beforeGame = makeGame(), afterGame = makeGame();
    const beforeGear = [], afterGear = [];
    for (const floor of floors) for (let b = 0; b < floor.battles; b++) {
      const enemies = makeEncounter(data, node.id, floor.floor, encounters, {
        boss: floor.lastBattleIsBoss && b === floor.battles - 1, season: season.id, elites: true,
      });
      const rewardSeed = seed + 41527 * floor.floor + 3571 * b;
      const args = [node.id, floor.floor, enemies];
      const before = baselineLoot(data, beforeGame, ...args, rngFor(rewardSeed), { route: floors });
      const after = rollBattleLoot(data, afterGame, ...args, rngFor(rewardSeed), { route: floors });
      assert.equal(after.gold, before.gold);
      assert.deepEqual(after.materials, before.materials);
      beforeGear.push(...before.gear);
      afterGear.push(...after.gear);
      battleCount++;
    }
    tally(row.before, beforeGear);
    tally(row.after, afterGear);
    row.laps++;
  }
}
console.log('MAP,laps,avgNormalBefore,avgNormalAfter,avgUniqueBefore,avgUniqueAfter,avgAllSaleBefore,avgAllSaleAfter,avgAllDismantlePowderBefore,avgAllDismantlePowderAfter');
for (const [map, r] of results) {
  console.log([map,r.laps,...['normal','unique','resale','powder'].flatMap(k =>
    [r.before,r.after].map(s => (s[k] / r.laps).toFixed(2)))].join(','));
}
console.log('Gold and material drops matched exactly in %d paired battles.', battleCount);
