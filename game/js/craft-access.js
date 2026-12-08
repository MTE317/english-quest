import { armorAcquisitionDefinition, individualDefinition, individualRecipe, usesIndividualEquipment } from './individual-equipment.js?v=individual-weapon-rules-1';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=affix-registry-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';

/** 公開レシピに既存の地域横断素材と、共通の製作評価を適用する。 */
function publishedCraftRecipe(data, recipe) {
  const materials = data.map1Crafting?.regionalMaterials.get(recipe.id);
  const affixQuality = data.map1Crafting?.affixQuality;
  const fixedEffects = affixQuality && data.map1Crafting.namedCraftEffects?.get(recipe.itemId ?? recipe.id);
  if (!materials && !affixQuality) return recipe;
  return { ...recipe, ...(materials ? { materials, map1Crafting: true } : {}), affixQuality, ...(fixedEffects ? { fixedEffects } : {}) };
}

/** 公開済み装備の制作経路を返す。通常制作はレシピを持たない。 */
export function craftAccess(data, def) {
  if (!def) return null;
  const weapon = data.weaponCrafting?.get(def.id);
  if (weapon) return { recipe: weapon };
  const regional = data.regionalCrafting;
  const special = regional?.recipes.get(def.id);
  if (special) return { recipe: special };

  const existing = existingCraftAccess(data, def);
  if (existing) return existing;
  const generic = regional?.genericRecipes.get(def.id);
  return generic ? { recipe: generic } : null;
}

function existingCraftAccess(data, def) {
  const map1Recipe = data.map1Crafting?.recipes.get(def.id);
  if (map1Recipe) return { recipe: map1Recipe };
  if (def.unique) return null;
  const armor = armorAcquisitionDefinition(data, def.id);
  if (armor) {
    const recipe = data.armorEquipment.recipes.get(armor.recipeId);
    if (recipe?.status !== 'public' || !armor.uniquePool) return null;
    return { recipe: publishedCraftRecipe(data, recipe) };
  }
  if (def.armorV1Addition) return null;
  if(usesIndividualEquipment(data)){
    const actual=individualDefinition(data,def.id);
    const recipe=individualRecipe(data,actual);
    if(!recipe||!actual.uniquePool)return null;
    return { recipe: publishedCraftRecipe(data, recipe) };
  }
  if(usesAffixV2(data) && !def.uniquePool)return null;
  const recipe = data.recipes.find(r => r.id === def.id);
  if (!recipe && !def.source?.includes('制作')) return null;
  // 旧データでは工房ランク表を通常制作の登録確認に使う。
  const configuredRank = recipe ? Number(recipe.workshop_rank) : Math.min(Infinity,
    ...data.facilityRanks.filter(r => Number(r.craft_star_cap) >= def.star).map(r => Number(r.rank)));
  if (!Number.isInteger(configuredRank) || configuredRank < 1) return null;
  return { recipe };
}

// 同じ素材を使う公開レシピ全部の合計ではなく、任意の1点を製作できる量を残す。
const reservations = new WeakMap();
export function craftMaterialReservations(data) {
  if (!reservations.has(data)) {
    const reserve = new Map();
    for (const def of data.equipment.values()) {
      const recipe = craftAccess(data, def)?.recipe;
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
