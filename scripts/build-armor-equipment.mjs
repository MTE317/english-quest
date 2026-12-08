import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsv } from '../game/js/csv.js';
import { canonicalEffectId, isResistanceAffix } from '../game/js/affix-rulebook-v2.js';

const root = new URL('../', import.meta.url);
const input = 'docs/design/armor-cloak-accessories-20261206/results/';
const target = new URL('data/armor_equipment_v1.json', root);
const read = name => readFileSync(new URL(name, root), 'utf8');
const json = name => JSON.parse(read(name).replace(/^\uFEFF/, ''));
const csv = name => {
  const parsed = parseCsv(read(name));
  assert.deepEqual(parsed.errors, [], name);
  return parsed.rows;
};
const indexed = rows => {
  const map = new Map(rows.map(row => [row.id, row]));
  assert.equal(map.size, rows.length);
  return map;
};
const counts = (rows, key, expected) => {
  for (const [name, n] of Object.entries(expected)) assert.equal(rows.filter(r => r[key] === name).length, n, key + ':' + name);
};
const normal = indexed(csv('data/equipment.csv'));
const unique = indexed(csv('data/uniques.csv'));
const oldRecipes = indexed(csv('data/recipes.csv'));
const packed = json('data/individual_equipment_v2.json');
const overrides = json('data/equipment_rules.json').recipeMaterialGeneration2.craft;
const design = json(input + 'master.json');
const recipeRows = json(input + 'recipes.json');
const designRecipes = indexed(recipeRows);
const slots = ['head', 'body', 'arm', 'cloak', 'accessory'];
const armor = slots.slice(0, 3);
const oldIds = new Set([...normal.values(), ...unique.values(), ...oldRecipes.values()].filter(x => slots.includes(x.slot)).map(x => x.id));
const dungeons = new Set(Array.from({ length: 5 }, (_, i) => json('data/world_map' + (i + 1) + '.json').nodes).flat().map(n => n.id));
const ids = new Set(json('data/affix_rules_v2.json').families.flatMap(f =>
  [...f.targets, ...(f.fixedOnlyTargets ?? [])].map(t => t ? f.id + ':' + t : f.id)).concat('DOT_POWER', 'STATUS_RATE'));
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isSafeInteger(value) && number(value, min, max);
const validId = id => typeof id === 'string' && /^[a-z][a-z0-9_]*$/.test(id);
function effects(values, fixed, label) {
  const entries = Object.entries(values).map(([id, value]) => [canonicalEffectId(id), value]);
  const out = Object.fromEntries(entries);
  assert.equal(Object.keys(out).length, entries.length, label);
  for (const [id, v] of entries) {
    assert(ids.has(id) && !/^(ELEMENT|STATUS_ON_HIT):/.test(id), label + ':' + id);
    assert(fixed ? number(v, id.startsWith('ELEM_RES:') ? -100 : 0, 100) :
      number(v, 0, 1000) || Array.isArray(v) && v.length === 2 && number(v[0], 0, 1000) && number(v[1], v[0], 1000), label + ':' + id);
  }
  return out;
}
assert.equal(design.length, 506);
assert.equal(oldIds.size, 497);
assert.equal(recipeRows.length, 93);
counts(design, 'status', { public: 182, starter_only: 9, legacy_only: 198, deferred: 117 });
counts(design, 'group', { generic: 336, craft: 93, unique: 77 });
counts(design.filter(r => r.status === 'public'), 'group', { generic: 98, craft: 72, unique: 12 });
counts(design, 'slot', { head: 108, body: 107, arm: 98, cloak: 54, accessory: 139 });
const equipment = design.map(row => {
  const { id, name, slot, category, star, status, group: classification, base, description } = row;
  assert(validId(id) && slots.includes(slot) && integer(star, 1, 12) && name && description, id);
  assert(row.dungeons.every(key => dungeons.has(key)), id + ' dungeon');
  const before = normal.get(id) ?? unique.get(id) ?? normal.get(oldRecipes.get(id)?.base_equipment_id);
  const armorWeight = armor.includes(slot) ? category : null;
  assert(armorWeight === null || ['heavy', 'medium', 'light'].includes(armorWeight), id);
  if (before) assert.deepEqual([slot, star, armorWeight], [before.slot, Number(before.star), before.armor_weight || null], id);
  assert(Object.keys(base).length && Object.entries(base).every(([key, v]) =>
    ['HP', 'MP', 'STR', 'DEX', 'MAG', 'DEF', 'RES', 'SPD'].includes(key) && number(v, 0, 10000)), id);
  const intrinsicEffects = effects(row.fixed, true, id);
  const uniquePool = effects(row.uniquePool, false, id);
  assert.equal(Object.keys(uniquePool).length, classification === 'generic' ? 0 : 4, id);
  assert(Object.keys(uniquePool).every(key => !Object.hasOwn(intrinsicEffects, key)), id);
  const recipeId = row.recipe;
  if (classification === 'craft') {
    const recipe = designRecipes.get(recipeId);
    assert(recipeId === id && recipe?.status === status && recipe.star === star && recipe.workshop === row.workshop, id);
  } else assert.equal(recipeId, null, id);
  const kind = before?.weapon_type_or_kind || before?.kind || (slot === 'accessory' ? category : null);
  return { id, name, slot, kind, category, armorWeight, star, status, classification, base, intrinsicEffects,
    uniquePool, recipeId, itemLv: before ? Number(before.item_lv) : null, description };
});
const byId = indexed(equipment);
assert([...oldIds].every(id => byId.has(id)) && equipment.filter(row => !oldIds.has(row.id)).length === 9);
assert(packed.otherSlots.every(([id]) => oldIds.has(id) && byId.has(id)));
for (let star = 1; star <= 7; star++) {
  const rows = equipment.filter(r => r.star === star && r.classification === 'generic' && r.status === 'public');
  assert.equal(rows.length, 14);
  for (const slot of armor) counts(rows.filter(r => r.slot === slot), 'category', { heavy: 1, medium: 1, light: 1 });
  counts(rows.filter(r => r.slot === 'accessory'), 'category', { ring: 1, necklace: 1, bracelet: 1, charm: 1 });
  assert.equal(rows.filter(r => r.slot === 'cloak').length, 1);
}
const conflicts = { craft: {} };
const recipes = recipeRows.map(row => {
  const { id, workshop, gold, status } = row;
  assert(byId.get(id)?.recipeId === id && integer(workshop, 1, 11) && integer(gold, 0, Number.MAX_SAFE_INTEGER), id);
  const entries = Object.entries(row.materials);
  assert(entries.length && entries.every(([key, n]) => validId(key) && integer(n, 1, 1000)), id);
  const proposed = entries.map(([k, n]) => k + ':' + n).join('|');
  const patch = overrides[id];
  if (patch) {
    assert.equal(oldRecipes.get(id)?.materials, patch.from, id);
    assert.equal(status, 'public', id);
    assert.notEqual(proposed, patch.to, id);
    conflicts.craft[id] = { policy: 'keep-live-302-until-matched-replay', live: patch.to, design: proposed };
  }
  return { id, itemId: id, workshop_rank: workshop, gold, status, materials: patch?.to ?? proposed };
});
assert.deepEqual(Object.keys(conflicts.craft).sort(), Object.keys(overrides).sort());
assert.equal(Object.keys(conflicts.craft).length, 15);
const changes = new Map();
for (const row of csv(input + 'strong-enemies.csv')) {
  if (!row.added) continue;
  const { monster, added } = row;
  const probability = Number(row.addedPerKill);
  const approved = JSON.parse(row.afterExisting);
  assert(number(probability, 0.0001, 1) && byId.get(added)?.classification === 'unique' && byId.get(added)?.status === 'public', monster);
  const next = { added, probability, approved };
  if (changes.has(monster)) assert.deepEqual(changes.get(monster), next, monster);
  else changes.set(monster, next);
}
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const drops = packed.drops.filter(([monster]) => changes.has(monster)).map(([monster, total, candidates]) => {
  const { added, probability, approved } = changes.get(monster);
  const all = candidates.reduce((sum, [, weight]) => sum + weight, 0);
  const current = candidates.map(([id, weight]) => [id, total * weight / all]);
  assert.deepEqual(current.map(([id]) => id), Object.keys(approved), monster);
  for (const [id, p] of current) assert(Math.abs(p - approved[id]) < 1e-12, monster);
  const nextTotal = Math.round((total + probability) * 10000) / 10000;
  assert(number(nextTotal, 0, 1) && !current.some(([id]) => id === added), monster);
  const next = [...current, [added, probability]].map(([id, p]) => [id, Math.round(p * 10000)]);
  assert.equal(next.reduce((s, [, w]) => s + w, 0), Math.round(nextTotal * 10000), monster);
  const d = next.reduce((a, [, w]) => gcd(a, w), 0);
  return [monster, nextTotal, next.map(([id, w]) => [id, w / d])];
});
assert.equal(changes.size, 5);
assert.equal(drops.length, 5);

const resistance = json('data/early_resistance_accessories.json');
const expectedResistances = new Set([
  ...csv('data/elements.csv').map(row => 'ELEM_RES:' + row.id),
  ...csv('data/status_effects.csv').map(row => 'STATUS_RES:' + row.id),
]);
assert.equal(resistance.items.length, expectedResistances.size);
const recipeById = indexed(recipes);
for (const [effect, name, star, kind, value, profile, replaces] of resistance.items) {
  const id = 'craft_resist_' + effect.toLowerCase().replace(':', '_');
  assert(expectedResistances.delete(effect) && [1, 2].includes(star) && number(value, 1, 15), id);
  assert(!byId.has(id) && !normal.has(id) && !unique.has(id) && !oldRecipes.has(id), id);
  const base = byId.get(kind + (star === 1 ? '_t2' : '_t4'));
  assert(base?.slot === 'accessory' && base.star === star, id);
  let uniquePool;
  if (replaces) {
    const previous = byId.get(replaces), previousRecipe = recipeById.get(replaces);
    assert(previous?.status === 'public' && previousRecipe?.status === 'public'
      && previous.kind === kind && previous.star === star && previous.name === name, id);
    // Keep the old ID for equipped and stored copies. The workshop offers the new recipe.
    previousRecipe.status = 'legacy_only';
    uniquePool = { ...previous.uniquePool };
    const replacement = resistance.replacedCandidates[replaces];
    if (replacement) {
      const [from, to, amount] = replacement;
      assert(Object.hasOwn(uniquePool, from) && !Object.hasOwn(uniquePool, to), id);
      delete uniquePool[from];
      uniquePool[to] = amount;
    }
  } else {
    uniquePool = Object.fromEntries(Object.entries(resistance.profiles[profile]).map(([key, values]) =>
      [key, values[star - 1]]));
  }
  assert.equal(Object.keys(uniquePool).length, 4, id);
  assert(!Object.keys(uniquePool).some(isResistanceAffix), id);
  const intrinsicEffects = effects({ [effect]: value }, true, id);
  const row = { ...base, id, name, classification: 'craft', intrinsicEffects,
    uniquePool: effects(uniquePool, false, id), recipeId: id, fixedResistanceOnly: true,
    description: '固定耐性を持つ対策用の装飾品。' };
  byId.set(id, row);
  equipment.push(row);
  const [first, second] = resistance.materials[kind];
  assert(validId(first) && validId(second) && first !== second, id);
  recipes.push({ id, itemId: id, workshop_rank: star, gold: star === 1 ? 400 : 600,
    status: 'public', materials: star === 1 ? first + ':3|' + second + ':2' : first + ':4|' + second + ':3' });
}
assert.equal(expectedResistances.size, 0);
const armorAffinities = json('data/named_armor_affinities.json');
const affinityDrops = new Map();
const elements = new Set(csv('data/elements.csv').map(row => row.id));
for (const [previousId, affinity] of Object.entries(armorAffinities)) {
  const previous = byId.get(previousId);
  const id = 'affinity_' + previousId;
  assert(previous?.status === 'public' && armor.includes(previous.slot)
    && ['craft', 'unique'].includes(previous.classification) && !byId.has(id), previousId);
  const entries = Object.entries(affinity);
  assert(entries.every(([key, value]) => elements.has(key) && integer(value, -35, 35) && value !== 0), id);
  const positives = entries.filter(([, value]) => value > 0).length;
  assert(positives >= 1 && positives <= 2 && entries.length === positives + 1, id);
  assert(previous.slot !== 'body' || positives === 2, id);

  const resistanceEffects = Object.fromEntries(entries.map(([key, value]) => ['ELEM_RES:' + key, value]));
  const independentEffects = Object.entries(previous.intrinsicEffects).filter(([key]) => !key.startsWith('ELEM_RES:'));
  const intrinsicEffects = effects({ ...Object.fromEntries(independentEffects), ...resistanceEffects }, true, id);
  assert(Object.keys(previous.uniquePool).every(key => !Object.hasOwn(intrinsicEffects, key)), id);

  const row = { ...previous, id, intrinsicEffects };
  if (previous.classification === 'craft') {
    const recipe = recipeById.get(previousId);
    assert(recipe?.status === 'public', id);
    row.recipeId = id;
    recipes.push({ ...recipe, id, itemId: id });
    recipe.status = 'legacy_only';
  } else {
    affinityDrops.set(previousId, id);
  }
  byId.set(id, row);
  equipment.push(row);
}
const overlaidSources = new Set(drops.map(([id]) => id));
for (const [source, chance, candidates] of packed.drops) {
  if (!overlaidSources.has(source) && candidates.some(([id]) => affinityDrops.has(id))) {
    drops.push([source, chance, candidates]);
  }
}
const placedAffinities = new Set();
for (const row of drops) {
  row[2] = row[2].map(([id, weight]) => {
    const updated = affinityDrops.get(id);
    if (updated) placedAffinities.add(id);
    return [updated ?? id, weight];
  });
}
assert.deepEqual(placedAffinities, new Set(affinityDrops.keys()));

const late = json('data/late_resistance_accessories.json');
const dropBySource = new Map(drops.map(row => [row[0], row]));
const originalDrops = new Map(packed.drops.map(row => [row[0], row]));
for (const [star, kind, name, effect, value, profile, source] of late.items) {
  const id = 'resist_s' + star + '_' + effect.toLowerCase().replace(':', '_');
  const base = byId.get(kind + '_t' + (star * 2));
  const classification = source ? 'unique' : 'craft';
  assert(base?.slot === 'accessory' && base.status === 'public'
    && integer(star, 3, 7) && !byId.has(id) && effect.includes(':')
    && isResistanceAffix(effect) && number(value, 1, 35), id);
  const pool = Object.fromEntries(late.profiles[profile].map(key => [key, late.values[key]?.[star - 3]]));
  assert(Object.keys(pool).length === 4 && !Object.keys(pool).some(isResistanceAffix), id);
  const row = { ...base, id, name, classification, recipeId: source ? null : id, fixedResistanceOnly: true,
    intrinsicEffects: effects({ [effect]: value }, true, id), uniquePool: effects(pool, false, id),
    description: '固定耐性を持つ対策用の装飾品。' };
  byId.set(id, row);
  equipment.push(row);
  if (source) {
    const previous = dropBySource.get(source) ?? originalDrops.get(source);
    assert(previous && number(previous[1] + late.strongChance, 0, 1), id);
    const totalWeight = previous[2].reduce((sum, [, weight]) => sum + weight, 0) || 1;
    const oldBasis = Math.round(previous[1] * 10000);
    const newBasis = Math.round(late.strongChance * 10000);
    assert.equal(previous[1], oldBasis / 10000, id);
    assert.equal(late.strongChance, newBasis / 10000, id);
    const rawWeights = [...previous[2].map(([key, weight]) => [key, weight * oldBasis]),
      [id, newBasis * totalWeight]];
    const divisor = rawWeights.reduce((sum, [, weight]) => gcd(sum, weight), 0);
    const reward = [source, (oldBasis + newBasis) / 10000,
      rawWeights.map(([key, weight]) => [key, weight / divisor])];
    if (dropBySource.has(source)) drops[drops.indexOf(previous)] = reward;
    else drops.push(reward);
    dropBySource.set(source, reward);
  } else {
    const [first, second] = late.materials[star][kind];
    const [firstCount, secondCount] = late.materialCounts[star];
    const gold = late.gold[star];
    assert(validId(first) && validId(second) && first !== second && integer(firstCount, 1, 1000)
      && integer(secondCount, 1, 1000) && integer(gold, 1, Number.MAX_SAFE_INTEGER), id);
    recipes.push({ id, itemId: id, workshop_rank: star, gold, status: 'public',
      materials: first + ':' + firstCount + '|' + second + ':' + secondCount });
  }
}

const format = rows => '[\n' + rows.map(r => '    ' + JSON.stringify(r)).join(',\n') + '\n  ]';
const output = '{\n  "schema": 1,\n  "source": "#301",\n  "equipment": ' + format(equipment) +
  ',\n  "recipes": ' + format(recipes) + ',\n  "drops": ' + format(drops) +
  ',\n  "conflicts": ' + JSON.stringify(conflicts) + '\n}\n';
assert.deepEqual(JSON.parse(output), { schema: 1, source: '#301', equipment, recipes, drops, conflicts });
if (process.argv[2] === '--check') assert.equal(readFileSync(target, 'utf8'), output, 'Regenerate using scripts/build-armor-equipment.mjs');
else if (!process.argv[2]) writeFileSync(target, output);
else throw Error('Unknown option: ' + process.argv[2]);
console.log(`Armor: ${equipment.length} definitions, ${recipes.length} recipes, ${drops.length} strong overrides`);
