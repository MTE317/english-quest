import { parseAmounts } from './csv.js?v=skill-growth-2';
import { STONE_STAGES, stoneFragmentId, ENCHANT_POWDER_ID } from './workshop-materials.js?v=total-test-1';
import { installRegionalCrafting } from './regional-crafting.js';

const VERSION = 1;
const PROGRESSION_GATES = new Set(['start', 'three_star1', 'valley_clear', 'castle_clear']);
const SERIES = new Set(['basic', 'crafted', 'advanced']);
const CHANGES = new Set(['make_basic', 'convert_generic', 'retune', 'move_drop', 'add']);
const workshopDrops = new Set([ENCHANT_POWDER_ID,
  ...STONE_STAGES.flatMap((stage, index) => [stage.id, stoneFragmentId(index + 1)])]);
const positive = value => Number.isSafeInteger(value) && value > 0;
const chance = value => positive(value) && value < 100;

/** The MAP1 tables are keyed by entry location, not by the monster's global definition. */
export function installMap1Crafting(data, config, map1Nodes) {
  if (!config) return data;
  if (config.version !== VERSION || !data.worldEnemyRedesign || !map1Nodes?.length) {
    throw new Error('MAP1の製作設定に対応していません。');
  }
  const affixQuality = config.affixQuality;
  if (affixQuality && (affixQuality.slots !== 6 || !Array.isArray(affixQuality.thresholds) || affixQuality.thresholds.length !== 6
      || !affixQuality.thresholds.every((score, i, thresholds) =>
        Number.isFinite(score) && score > affixQuality.slots && score <= 2 * affixQuality.slots
        && (!i || score > thresholds[i - 1])))) {
    throw new Error('MAP1の製作品のレアリティ境界が不正です。');
  }
  const locations = new Map(map1Nodes.map(node => [node.key, data.worldRoutes.nodes.find(n => n.id === node.id)]));
  const sites = new Map();
  const star1 = [];
  const encounters = new Map();
  for (const node of locations.values()) {
    if (!node) throw new Error('MAP1の報酬地点が見つかりません。');
    sites.set(node.id, node);
    if (node.rank === 1) star1.push(node.id);
    encounters.set(node.key, new Set([
      ...node.sections.flatMap(section => section.pool),
      ...Object.values(node.fixedBattles).flatMap(battle => battle.enemies),
      ...node.bounties.map(bounty => bounty.id),
    ]));
  }

  const rareIds = new Set();
  for (const [id, name, rank, sourceMonster] of config.rareMaterials) {
    if (!id || !name || !positive(rank) || rareIds.has(id) || !data.monsters.has(sourceMonster)) {
      throw new Error('MAP1の固有素材が不正：' + id);
    }
    rareIds.add(id);
    if (!data.materials.has(id)) {
      data.materials.set(id, { id, name, rank, kind: 'rare', sourceMonster, season: 'all', element: '' });
    }
  }

  const drops = new Map();
  const sources = new Map();
  const assigned = new Map([...sites.keys()].map(id => [id, new Set()]));
  for (const [enemy, keys, essence, essencePct, rare, count, rarePct] of config.drops) {
    if (drops.has(enemy) || !keys.length || !keys.every(key => encounters.get(key)?.has(enemy))
        || !data.essenceDefs.has(essence) || !chance(essencePct)
        || (rare ? !rareIds.has(rare) || !positive(count) || !chance(rarePct) : count != null || rarePct != null)) {
      throw new Error('MAP1のドロップが不正：' + enemy);
    }
    const materials = [{ id: essence, count: 1, chance: essencePct / 100 }];
    if (rare) materials.push({ id: rare, count, chance: rarePct / 100 });
    const sourceSites = keys.map(key => locations.get(key));
    for (const node of sourceSites) assigned.get(node.id).add(enemy);
    for (const { id } of materials) {
      if (!sources.has(id)) sources.set(id, []);
      sources.get(id).push({ enemy, sites: sourceSites });
    }
    drops.set(enemy, materials);
  }
  for (const node of sites.values()) {
    if (encounters.get(node.key).size !== assigned.get(node.id).size) {
      throw new Error('MAP1のドロップが未設定：' + node.name);
    }
  }

  function validAmounts(materials, validId) {
    const parts = parseAmounts(materials);
    return new Set(parts.map(part => part.id)).size === parts.length
      && parts.every(({ id, count }) => validId(id) && positive(count));
  }
  const recipes = new Map();
  for (const [id, series, change, gold, materials, gate, weaponBase, fixedEffects] of config.recipes) {
    const def = data.equipment.get(id);
    const common = change === 'make_basic' || change === 'convert_generic';
    if (!def || recipes.has(id) || !SERIES.has(series) || !CHANGES.has(change)
        || !Number.isSafeInteger(gold) || gold < 0 || typeof materials !== 'string'
        || (series === 'basic') !== (materials === '')
        || (series === 'basic' && def.slot === 'weapon' && def.star !== 1)
        || !validAmounts(materials, material => sources.has(material))
        || !(PROGRESSION_GATES.has(gate) || drops.has(gate))
        || (weaponBase != null && (def.slot !== 'weapon' || series !== 'advanced' || !positive(weaponBase)))) {
      throw new Error('MAP1の製作レシピが不正：' + id);
    }
    if (fixedEffects && Object.entries(fixedEffects).some(([effect, value]) =>
      !data.affixV2.registry.get(effect)?.supported || !Number.isFinite(value))) {
      throw new Error('MAP1の製作品の固定効果が不正：' + id);
    }
    recipes.set(id, { id, series, gold, materials, gate, common, weaponBase,
      hiddenUntilUnlocked: change === 'move_drop' || series === 'advanced', map1Crafting: true,
      affixQuality, fixedEffects: affixQuality ? fixedEffects : undefined });
  }

  const regionalMaterials = new Map();
  for (const [id, materials] of config.regionalMaterials) {
    if (regionalMaterials.has(id) || !data.armorEquipment.recipes.has(id)
        || !validAmounts(materials, material => data.materials.has(material))) {
      throw new Error('MAP1に関係する地域横断レシピが不正：' + id);
    }
    regionalMaterials.set(id, materials);
  }
  // 保存済みの品の定義や旧固有プールは書き換えない。新規製作時だけ個体へ転記する。
  const namedCraftEffects = new Map();
  for (const [id, effects] of Object.entries(config.namedCraftEffects ?? {})) {
    const def = data.armorEquipment?.definitions.get(id) ?? data.individualEquipment?.definitions.get(id);
    if (!def || Object.keys(effects).length !== 1 || Object.entries(effects).some(([key, value]) =>
      !Object.hasOwn(def.uniquePool ?? {}, key) || Object.hasOwn(def.intrinsicEffects ?? {}, key) ||
      Object.hasOwn(recipes.get(id)?.fixedEffects ?? {}, key) || !Number.isFinite(value) || value <= 0)) {
      throw new Error('名前付き製作品の固定効果が不正：' + id);
    }
    namedCraftEffects.set(id, effects);
    const recipe = recipes.get(id);
    if (affixQuality && recipe) recipe.fixedEffects = { ...recipe.fixedEffects, ...effects };
  }
  data.map1Crafting = { version: config.version, sites, star1, drops, sources, recipes, regionalMaterials, affixQuality, namedCraftEffects };
  installRegionalCrafting(data, config.regional);
  return data;
}

export function map1WorkshopDrops(profile) {
  return (profile?.extras ?? []).filter(row => workshopDrops.has(row.id) && row.chance > 0);
}

export function usesMap1Loot(data, run, dungeonId = run?.dungeonId) {
  const config = data.map1Crafting;
  return Boolean(config && run?.map1CraftingVersion === config.version && config.sites.has(dungeonId));
}

export function map1CraftAccess(data, recipe, game) {
  const { gate } = recipe;
  const cleared = game?.cleared ?? {};
  switch (gate) {
    case 'start':
      return { unlocked: true, requirement: '開始時' };
    case 'three_star1': {
      const count = data.map1Crafting.star1.filter(id => cleared[id] > 0).length;
      return { unlocked: count >= 3, requirement: '異なる★1地点を3か所踏破（' + Math.min(count, 3) + '/3）' };
    }
    case 'valley_clear':
      return { unlocked: cleared.map1_valley > 0, requirement: '獣群の谷を踏破' };
    case 'castle_clear':
      return { unlocked: cleared.map1_castle > 0, requirement: '荊冠の古城を踏破' };
    default:
      return { unlocked: (game?.catalog?.defeats?.[gate] ?? 0) > 0, requirement: data.monsters.get(gate).name + 'を討伐' };
  }
}

export function knownMap1MaterialSources(data, game, material) {
  const visited = new Set(game.worldJourney?.visited);
  const seen = new Set(game.catalog?.monsters);
  const bySite = new Map();
  for (const { enemy, sites } of data.map1Crafting?.sources.get(material) ?? []) {
    if (!seen.has(enemy)) continue;
    for (const site of sites) {
      if (!visited.has(site.key)) continue;
      if (!bySite.has(site.id)) bySite.set(site.id, { name: site.name, enemies: [] });
      bySite.get(site.id).enemies.push(data.monsters.get(enemy).name);
    }
  }
  return [...bySite.values()];
}
