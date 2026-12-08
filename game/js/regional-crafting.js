import { AFFIX_V2 } from './affix-rulebook-v2.js?v=affix-registry-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';
import { gearDropPool } from './gear-drop-rules.js?v=compact-drops-2';
import { ARMOR_DEFINITION_V1 } from './individual-equipment.js?v=individual-weapon-rules-1';

export function installRegionalCrafting(data, config) {
  if (!config) return;
  const affixQuality = data.map1Crafting.affixQuality;
  if (config.version !== 1 || !affixQuality) throw Error('MAP2〜5の製作設定に対応していません。');

  const nodes = data.worldRoutes.nodes.filter(node => !node.pending && !data.map1Crafting.sites.has(node.id));
  const sites = new Set(nodes.map(node => node.id));
  const sources = new Map();
  for (const node of nodes) {
    for (const id of [node.bossId, ...Object.values(node.fixedBattles ?? {}).map(battle => battle.boss),
      ...(node.bounties ?? []).map(bounty => bounty.id)].filter(Boolean)) {
      const dungeons = sources.get(id) ?? new Set();
      dungeons.add(node.id);
      sources.set(id, dungeons);
    }
  }

  const addedMaterials = new Map();
  for (const [enemy, id, name] of config.materials) {
    const dungeons = sources.get(enemy);
    if (!dungeons || !id || !name || data.materials.has(id) || addedMaterials.has(enemy)
        || data.rewardProfiles[enemy]?.role !== 'midboss') {
      throw Error('中ボスの製作素材が不正：' + enemy);
    }
    const rank = Math.min(...[...dungeons].map(dungeonId => data.dungeons.get(dungeonId).rank));
    data.materials.set(id, { id, name, rank, kind: 'boss', sourceMonster: enemy, season: 'all', element: '' });
    addedMaterials.set(enemy, id);
  }

  const recipes = new Map();
  for (const [id, enemy, materials, fixedEffects] of config.recipes) {
    const def = data.armorEquipment.definitions.get(id) ?? data.individualEquipment.definitions.get(id);
    const profile = data.rewardProfiles[enemy];
    const material = addedMaterials.get(enemy) ?? (profile?.role === 'bounty' ? profile.common.id : profile?.guaranteed?.id);
    const quantity = addedMaterials.has(enemy) ? 1 : profile?.role === 'bounty' ? profile.common.min : profile?.guaranteed?.count;
    const [ingredient, ...others] = parseAmounts(materials);
    const gold = data.economy.get(def?.star)?.craft_gold;
    if (!def?.unique || !sources.has(enemy) || recipes.has(id) || !material || !data.materials.has(material)
        || ingredient?.id !== material || others.length || !Number.isSafeInteger(ingredient.count)
        || ingredient.count < 1 || ingredient.count > quantity || !Number.isFinite(gold)) {
      throw Error('強敵装備の製作レシピが不正：' + id);
    }
    if (fixedEffects && (Object.keys(fixedEffects).length !== 1 || Object.entries(fixedEffects).some(([effect, value]) =>
      !Object.hasOwn(def.uniquePool ?? {}, effect) || Object.hasOwn(def.intrinsicEffects ?? {}, effect)
      || !Number.isFinite(value) || value <= 0))) {
      throw Error('強敵装備の固定効果が不正：' + id);
    }
    recipes.set(id, { id, enemy, materials, gold, fixedEffects, affixQuality, regionalCrafting: true, hiddenUntilUnlocked: true });
  }

  const genericRecipes = new Map();
  for (const star of config.genericStars) {
    const gold = data.economy.get(star)?.craft_gold;
    if (!Number.isFinite(gold) || !nodes.some(node => node.rank === star)) {
      throw Error('標準装備の製作ランクが不正：' + star);
    }
    const pool = gearDropPool(data, star, AFFIX_V2, ARMOR_DEFINITION_V1);
    for (const def of Object.values(pool).flat()) {
      genericRecipes.set(def.id, { id: def.id, workshop_rank: star, gold, materials: '',
        genericMaterials: true, common: true, affixQuality, regionalCrafting: true });
    }
  }
  // MAP1と同じ1体1個の直接エッセンス枠。通常素材の既存用途は別枠で維持する。
  const essenceDrops = new Map();
  for (const node of nodes) {
    const ids = new Set([
      ...node.sections.flatMap(section => section.pool),
      ...Object.values(node.fixedBattles ?? {}).flatMap(battle => battle.enemies),
      ...(node.bounties ?? []).map(bounty => bounty.id),
    ]);
    for (const id of ids) {
      if (essenceDrops.has(id)) continue;
      const shared = data.map1Crafting.drops.get(id)?.[0];
      if (shared && data.essenceDefs.has(shared.id)) {
        essenceDrops.set(id, { ...shared });
        continue;
      }
      const monster = data.monsters.get(id);
      const design = data.worldEnemyRedesign?.enemies[id];
      const grade = design?.grade;
      const strong = ['midboss', 'regionalBoss', 'optionalBoss', 'bounty'].includes(grade);
      const family = data.essences.families.find(row => row.types?.some(type => monster.types.includes(type)));
      const stage = Math.ceil((monster.rank ?? node.rank) / 3);
      const target = design?.material?.essence
        ? 'essence_' + design.material.essence
        : family && 'essence_' + family.id + '_' + stage;
      if (!data.essenceDefs.has(target)) throw Error('地域エッセンスの設定が不正：' + id);
      essenceDrops.set(id, { id: target, count: 1, chance: strong ? .9 : grade === 'strong' ? .8 : .7 });
    }
  }
  data.regionalCrafting = { version: config.version, essenceVersion: 1, sites, addedMaterials, sources, recipes, genericRecipes, essenceDrops };
}

export function usesRegionalCraftingLoot(data, run, dungeonId = run?.dungeonId) {
  const config = data.regionalCrafting;
  return Boolean(config && run?.regionalCraftingVersion === config.version && config.sites.has(dungeonId));
}

export function regionalCraftMaterial(data, enemy, dungeonId) {
  const config = data.regionalCrafting;
  if (config && (!dungeonId || config.sources.get(enemy)?.has(dungeonId))) return config.addedMaterials.get(enemy);
  return undefined;
}

/** 既に出発済みの遠征は旧素材抽選のまま、新しい遠征のみ直接供給を有効にする。 */
export function usesRegionalEssenceLoot(data, run, dungeonId = run?.dungeonId) {
  return usesRegionalCraftingLoot(data, run, dungeonId)
    && run?.regionalEssenceVersion === data.regionalCrafting.essenceVersion;
}

export function regionalEssenceDrop(data, monsterId, dungeonId) {
  const regional = data.regionalCrafting;
  return regional && (!dungeonId || regional.sites.has(dungeonId))
    ? regional.essenceDrops?.get(monsterId) : undefined;
}
