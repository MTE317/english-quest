import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import { installIntroCrafting } from './intro-crafting.js?v=intro-crafting-1';
import { armorAcquisitionDefinition, individualDefinition, individualRecipe, usesIndividualEquipment } from './individual-equipment.js?v=gear12-1';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=alchemy-loot-1';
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
  if(materialCleanupActive(data))return null;
  const access = previousCraftAccess(data,def);
  const revised = data.materialCraftRecipes?.get(def?.id);
  if (!access || !revised) return access;
  return { recipe:{...access.recipe,...revised,affixQuality:access.recipe?.affixQuality ?? data.map1Crafting?.affixQuality,
    genericMaterials:false,materialCraftV2:true} };
}

export function installMaterialCraftRecipes(data, config) {
  if (!config) return data;
  if (config.version !== 1 || !data.monsterMaterialDrops || !data.map1Crafting?.affixQuality) throw Error('新素材制作設定が不正です。');
  installIntroCrafting(data, config.introCrafting);
  const intro = data.introCrafting;
  if (intro) intro.oldRecipes = config.recipes;
  const rows=new Map();
  for (const [id,[materialClass,materials,gold]] of Object.entries({...config.recipes, ...intro?.recipes})) {
    const def=data.equipment.get(id);
    const parts=parseAmounts(materials);
    const recognized = key => data.monsterMaterialDrops.materials.has(key) || data.essenceDefs.has(key) || intro?.ids.has(key)
      || /^basic_any_[1-7]$|^essence_any_[1-4]$/.test(key);
    const basicRank=key=>Number(/^basic_any_([1-7])$/.exec(key)?.[1] ??
      (data.materials.get(key)?.kind==='common' ? data.materials.get(key).rank : 0));
    if (!previousCraftAccess(data,def) || !Number.isSafeInteger(gold) || gold<0 || !parts.length
      || parts.some(({id,count})=>!recognized(id)||!Number.isSafeInteger(count)||count<1)
      || (def.star <= 5 && !parts.some(({id})=>basicRank(id)===def.star))) throw Error('新素材制作レシピが不正：'+id);
    if (Object.hasOwn(intro?.recipes ?? {}, id) && (def.star!==1 || !Object.hasOwn(config.recipes,id))) throw Error('序盤レシピの参照が不正：'+id);
    const weaponBase = intro?.weaponBases[id];
    rows.set(id,{materialClass,materials,gold,...(weaponBase==null?{}:{weaponBase})});
  }
  for (const def of data.equipment.values()) {
    if (def.star <= 5 && previousCraftAccess(data,def) && !rows.has(def.id)) throw Error('新素材制作レシピがありません：'+def.id);
  }
  data.materialCraftRecipes=rows;
  data.materialAlchemyRecipes=config.alchemy ?? {};
  return data;
}

function previousCraftAccess(data, def) {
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
