import assert from 'node:assert/strict';
import { loadData } from '../../../sim/balance.mjs';
import { auditRecipes } from '../recipe-economy/audit.mjs';
import { craftAccess } from '../legacy-adventure-v3/workshop.js';

const data = loadData({ worldLayout: 'map5', armorPreview: true });
const publicRecipes = [...data.armorEquipment.recipes.values()].filter(row => row.status === 'public');
assert.equal(publicRecipes.length, 72);
for (const row of publicRecipes) {
  const def = data.equipment.get(row.id);
  const access = craftAccess(data, def, row.workshop_rank);
  assert.ok(access?.unlocked, row.id);
  assert.equal(access.recipe, row);
}
// The source audit uses the real route graph, monster drops and conversions.
// This isolated report catalog leaves the runtime copy and public flag alone.
const catalog = { ...data, equipment: new Map(data.equipment), recipes: publicRecipes };
for (const row of publicRecipes) {
  const def = data.armorEquipment.definitions.get(row.id);
  catalog.equipment.set(row.id, { ...def, fixedEffects: def.intrinsicEffects });
}
const { rows } = auditRecipes(catalog);
const candidates = rows.filter(r => r.kind === 'equipment');
assert.equal(candidates.length, publicRecipes.length);
assert.deepEqual(candidates.filter(r => r.noSource.length).map(r => [r.id, r.noSource]), []);
console.log(JSON.stringify({
  recipes: candidates.length,
  hasSource: candidates.filter(r => !r.noSource.length).length,
  hasSeasonalOrOptionalRequirement: candidates.filter(r => r.seasonalOrOptional.length).length,
  stars6: candidates.filter(r => r.star === 6).length,
  stars7: candidates.filter(r => r.star === 7).length,
}));
