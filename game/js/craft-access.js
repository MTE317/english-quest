import { armorAcquisitionDefinition, individualDefinition, individualRecipe, usesIndividualEquipment } from './individual-equipment.js?v=individual-weapon-rules-1';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=affix-registry-1';
import { map1CraftAccess } from './map1-crafting.js?v=map1-crafting-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';

/** 公開レシピに既存の地域横断素材と、共通の製作評価を適用する。 */
function publishedCraftRecipe(data, recipe) {
  const materials = data.map1Crafting?.regionalMaterials.get(recipe.id);
  const affixQuality = data.map1Crafting?.affixQuality;
  const fixedEffects = affixQuality && data.map1Crafting.namedCraftEffects?.get(recipe.itemId ?? recipe.id);
  if (!materials && !affixQuality) return recipe;
  return { ...recipe, ...(materials ? { materials, map1Crafting: true } : {}), affixQuality, ...(fixedEffects ? { fixedEffects } : {}) };
}

export function craftAccess(data, def, workshopLevel, game) {
  if (!def) return null;
  const access = configuredCraftAccess(data, def, workshopLevel, game);
  // 武器は公開レシピがあれば最初から制作できる。素材と費用は支払い時に確認する。
  return def.slot === 'weapon' && access
    ? { recipe: access.recipe, requiredLevel: null, unlocked: true }
    : access;
}

function configuredCraftAccess(data, def, workshopLevel, game) {
  const weapon = data.weaponCrafting?.get(def.id);
  if (weapon) return { recipe: weapon, requiredLevel: null, unlocked: true };
  const regional = data.regionalCrafting;
  const special = regional?.recipes.get(def.id);
  if (special) return { recipe: special, requiredLevel: null,
    unlocked: (game?.catalog?.defeats?.[special.enemy] ?? 0) > 0,
    requirement: data.monsters.get(special.enemy).name + 'を討伐' };

  const existing = existingCraftAccess(data, def, workshopLevel, game);
  if (existing) return existing;
  const generic = regional?.genericRecipes.get(def.id);
  return generic ? { recipe: generic, requiredLevel: generic.workshop_rank,
    unlocked: workshopLevel >= generic.workshop_rank } : null;
}

/** MAP1の制作は踏破と討伐、既存の専用レシピは工房Lvで解放する。 */
function existingCraftAccess(data, def, workshopLevel, game) {
  const map1Recipe = data.map1Crafting?.recipes.get(def.id);
  if (map1Recipe) {
    return { recipe: map1Recipe, requiredLevel: null, ...map1CraftAccess(data, map1Recipe, game) };
  }
  if (def.unique) return null;
  const armor = armorAcquisitionDefinition(data, def.id);
  if (armor) {
    const recipe = data.armorEquipment.recipes.get(armor.recipeId);
    if (recipe?.status !== 'public' || !armor.uniquePool) return null;
    return { recipe: publishedCraftRecipe(data, recipe), requiredLevel: recipe.workshop_rank,
      unlocked: workshopLevel >= recipe.workshop_rank };
  }
  if (def.armorV1Addition) return null;
  if(usesIndividualEquipment(data)){
    const actual=individualDefinition(data,def.id);
    const recipe=individualRecipe(data,actual);
    if(!recipe||!actual.uniquePool)return null;
    const requiredLevel=Number(recipe.workshop_rank);
    return { recipe: publishedCraftRecipe(data, recipe), requiredLevel,
      unlocked: workshopLevel >= requiredLevel };
  }
  if(usesAffixV2(data) && !def.uniquePool)return null;
  const recipe = data.recipes.find(r => r.id === def.id);
  if (!recipe && !def.source?.includes('制作')) return null;
  const requiredLevel = recipe ? Number(recipe.workshop_rank) : Math.min(Infinity,
    ...data.facilityRanks.filter(r => Number(r.craft_star_cap) >= def.star).map(r => Number(r.rank)));
  if (!Number.isInteger(requiredLevel) || requiredLevel < 1) return null;
  const activeCap = recipe ? 0 : Number(data.facilityRanks.find(r => Number(r.rank) === workshopLevel)?.craft_star_cap);
  return { recipe, requiredLevel, unlocked: recipe ? workshopLevel >= requiredLevel : activeCap >= def.star };
}

// 同じ素材を使う公開レシピ全部の合計ではなく、任意の1点を製作できる量を残す。
const reservations = new WeakMap();
export function craftMaterialReservations(data) {
  if (!reservations.has(data)) {
    const reserve = new Map();
    for (const def of data.equipment.values()) {
      const recipe = craftAccess(data, def, 1)?.recipe;
      if (!recipe) continue;
      const amounts = new Map();
      for (const { id, count } of parseAmounts(recipe.materials ?? '')) {
        if (data.materials.get(id)?.kind === 'common') amounts.set(id, (amounts.get(id) ?? 0) + count);
      }
      for (const [id, count] of amounts) reserve.set(id, Math.max(reserve.get(id) ?? 0, count));
    }
    reservations.set(data, reserve);
  }
  return reservations.get(data);
}
