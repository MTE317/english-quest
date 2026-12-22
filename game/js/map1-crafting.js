import { parseAmounts } from './csv.js?v=skill-growth-2';
import { STONE_STAGES, stoneFragmentId, ENCHANT_POWDER_ID } from './workshop-materials.js?v=difficulty-equipment-1';
import { installRegionalCrafting } from './regional-crafting.js?v=ultimate-rarity-2';

const VERSION = 1;
const PROGRESSION_GATES = new Set(['start', 'three_star1', 'valley_clear', 'castle_clear']);
const SERIES = new Set(['basic', 'crafted', 'advanced']);
const CHANGES = new Set(['make_basic', 'convert_generic', 'retune', 'move_drop', 'add']);
const workshopDrops = new Set([ENCHANT_POWDER_ID,
  ...STONE_STAGES.flatMap((stage, index) => [stage.id, stoneFragmentId(index + 1)])]);
const positive = value => Number.isSafeInteger(value) && value > 0;
const chance = value => positive(value) && value < 100;

function validAffixQuality({ slots, slotWeights, thresholdsBySlots, thresholds }) {
  const rarityThresholdCounts = [0, 2, 3, 6, 6, 6, 6];
  return slots === 6 && Array.isArray(slotWeights) && slotWeights.length === slots + 1
    && slotWeights.every(positive) && slotWeights.reduce((sum, weight) => sum + weight, 0) === 100
    && Array.isArray(thresholdsBySlots) && thresholdsBySlots.length === slots
    && [...thresholdsBySlots, thresholds].every((row, count) =>
      Array.isArray(row) && row.length === rarityThresholdCounts[count]
      && row.every((score, index) =>
        Number.isFinite(score) && score > slots && score <= 2 * slots
        && (!index || score > row[index - 1])));
}

/** The MAP1 tables are keyed by entry location, not by the monster's global definition. */
export function installMap1Crafting(data, config, map1Nodes) {
  if (!config) return data;
  if (config.version !== VERSION || !data.worldEnemyRedesign || !map1Nodes?.length) {
    throw new Error('最初の地域の製作設定に対応していません。');
  }
  const affixQuality = config.affixQuality;
  if (affixQuality && !validAffixQuality(affixQuality)) {
    throw new Error('最初の地域の製作品のエンチャント枠数・レアリティ設定が不正です。');
  }
  const locations = new Map(map1Nodes.map(node => [node.key, data.worldRoutes.nodes.find(n => n.id === node.id)]));
  const sites = new Map();
  const encounters = new Map();
  for (const node of locations.values()) {
    if (!node) throw new Error('最初の地域の報酬地点が見つかりません。');
    sites.set(node.id, node);
    encounters.set(node.key, new Set([
      ...node.sections.flatMap(section => section.pool),
      ...Object.values(node.fixedBattles).flatMap(battle => battle.enemies),
      ...node.bounties.map(bounty => bounty.id),
    ]));
  }

  const rareIds = new Set();
  for (const [id, name, rank, sourceMonster] of config.rareMaterials) {
    if (!id || !name || !positive(rank) || rareIds.has(id) || !data.monsters.has(sourceMonster)) {
      throw new Error('最初の地域の固有素材が不正：' + id);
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
      throw new Error('最初の地域のドロップが不正：' + enemy);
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
      throw new Error('最初の地域のドロップが未設定：' + node.name);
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
      throw new Error('最初の地域の製作レシピが不正：' + id);
    }
    if (fixedEffects && Object.entries(fixedEffects).some(([effect, value]) =>
      !data.affixV2.registry.get(effect)?.supported || !Number.isFinite(value))) {
      throw new Error('最初の地域の製作品の固定効果が不正：' + id);
    }
    recipes.set(id, { id, series, gold, materials, gate, common, weaponBase,
      map1Crafting: true, affixQuality, fixedEffects: affixQuality ? fixedEffects : undefined });
  }

  const regionalMaterials = new Map();
  for (const [id, materials] of config.regionalMaterials) {
    if (regionalMaterials.has(id) || !data.armorEquipment.recipes.has(id)
        || !validAmounts(materials, material => data.materials.has(material))) {
      throw new Error('最初の地域に関係する地域横断レシピが不正：' + id);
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
  data.map1Crafting = { version: config.version, sites, drops, sources, recipes, regionalMaterials, affixQuality, namedCraftEffects };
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
