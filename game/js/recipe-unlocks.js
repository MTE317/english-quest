import { craftAccess } from './craft-access.js?v=crafting-followup-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';

export function installRecipeUnlocks(data, config) {
  if (!config) return data;
  const publicNodes = new Map(data.worldRoutes.nodes.filter(node => !node.pending).map(node => [node.id, node]));
  const sites = new Map();
  for (const [rank, ids] of Object.entries(config.sitesByStar)) {
    const star = Number(rank);
    if (!Number.isInteger(star) || star < 2 || !Array.isArray(ids) || !ids.length)
      throw new Error(`製作レシピの解放段階が不正：${rank}`);
    for (const id of ids) {
      if (!publicNodes.has(id) || sites.has(id)) throw new Error(`製作レシピの解放地点が不正：${id}`);
      sites.set(id, { key: publicNodes.get(id).key, star });
    }
  }

  const primaryMaterials = new Map(Object.entries(config.primaryMaterials ?? {}));
  const bossRecipes = new Map(Object.entries(config.bossRecipes ?? {}));
  const bosses = new Set([...publicNodes.values()].flatMap(node =>
    [node.bossId, ...Object.values(node.fixedBattles ?? {}).map(battle => battle.boss)]).filter(Boolean));
  const stars = new Set([1, ...[...sites.values()].map(site => site.star)]);
  const requirements = new Map();
  for (const def of data.equipment.values()) {
    const access = craftAccess(data, def);
    if (!access) continue;
    const sources = new Map(parseAmounts(access.recipe?.materials ?? '').flatMap(({ id }) => {
      const material = data.monsterMaterialDrops.materials.get(id);
      return material ? [[id, material.sourceMonster]] : [];
    }));
    const primary = primaryMaterials.get(def.id);
    const boss = bossRecipes.get(def.id);
    const monster = primary ? sources.get(primary) : sources.values().next().value;
    if ((!primary && new Set(sources.values()).size > 1) || (primary && !monster)
      || (boss && (monster || !bosses.has(boss))) || (!monster && !boss && !stars.has(def.star)))
      throw new Error(`製作レシピの解放条件が不正：${def.id}`);
    requirements.set(def.id, monster || boss ? { monster: monster ?? boss } : { star: def.star });
    primaryMaterials.delete(def.id);
    bossRecipes.delete(def.id);
  }
  if (primaryMaterials.size || bossRecipes.size) throw new Error('解放設定に未公開の製作レシピがあります。');
  const sourceMonsters = new Set([...requirements.values()].map(rule => rule.monster).filter(Boolean));
  data.recipeUnlocks = { requirements, sites, sourceMonsters, layout: data.worldRoutes.layout };
  return data;
}

function visitedRecipeStar(rules, game) {
  const visited = new Set(game.worldJourney?.layout === rules.layout ? game.worldJourney.visited : []);
  const stars = [...rules.sites].flatMap(([id, { key, star }]) =>
    visited.has(key) || game.cleared?.[id] > 0 ? [star] : []);
  return Math.max(1, ...stars);
}

function previousRecipeProgress(rules, game) {
  return { star: visitedRecipeStar(rules, game),
    victories: [...rules.sourceMonsters].filter(id => game.catalog?.defeats?.[id] > 0) };
}

function ensureRecipeProgress(data, game) {
  const catalog = (game.catalog ??= {});
  return (catalog.recipeProgress ??= previousRecipeProgress(data.recipeUnlocks, game));
}

/** 導入前の討伐記録を一度だけ引き継ぎ、地図移行後の訪問・踏破も反映する。 */
export function migrateRecipeProgress(data, game) {
  if (!data.recipeUnlocks) return;
  const progress = ensureRecipeProgress(data, game);
  progress.star = Math.max(progress.star, visitedRecipeStar(data.recipeUnlocks, game));
}

export function recordRecipeArrival(data, game, siteId) {
  const site = data.recipeUnlocks?.sites.get(siteId);
  if (!site) return;
  const progress = ensureRecipeProgress(data, game);
  progress.star = Math.max(progress.star, site.star);
}

export function recordRecipeVictory(data, game, enemies) {
  if (!data.recipeUnlocks) return;
  const { victories } = ensureRecipeProgress(data, game);
  for (const enemy of enemies) {
    const id = enemy.monsterId;
    if (enemy.hp <= 0 && data.recipeUnlocks.sourceMonsters.has(id) && !victories.includes(id)) victories.push(id);
  }
}

export function isRecipeUnlocked(data, game, equipmentId) {
  if (!data.recipeUnlocks) return true;
  const rule = data.recipeUnlocks.requirements.get(equipmentId);
  if (!rule) return false;
  return meetsRecipeRule(rule, recipeProgress(data.recipeUnlocks, game));
}

function recipeProgress(rules, game) {
  return game.catalog?.recipeProgress ?? previousRecipeProgress(rules, game);
}

function meetsRecipeRule(rule, { star, victories }) {
  return rule.monster ? victories.includes(rule.monster) : star >= rule.star;
}

/** 帰還時の解放状況を出発前と比べ、未確認の通知と一緒に保存する。 */
export function queueRecipeUnlockNotice(data, game, beforeRun) {
  if (!data.recipeUnlocks || !beforeRun) return;
  migrateRecipeProgress(data, game);
  const before = recipeProgress(data.recipeUnlocks, beforeRun);
  const after = recipeProgress(data.recipeUnlocks, game);
  const added = [...data.recipeUnlocks.requirements]
    .filter(([, rule]) => meetsRecipeRule(rule, after) && !meetsRecipeRule(rule, before))
    .map(([id]) => id);
  if (added.length) game.pendingRecipeUnlocks = [...new Set([...(game.pendingRecipeUnlocks ?? []), ...added])];
}
