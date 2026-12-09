import { parseAmounts } from './csv.js?v=skill-growth-2';

export function weaponCraftingDefinitions(config) {
  return (config?.weapons ?? []).map(([id, name, kind, star, hands, element, itemLevel]) =>
    [id, name, 'weapon', kind, star, hands, 'generic', 'public', false, null, element, {}, {}, '', itemLevel]);
}

/** 製作ルールは新しい個体に記録し、既存の装備定義を変更しない。 */
export function installWeaponCrafting(data, config) {
  if (!config) return;
  const affixQuality = data.map1Crafting.affixQuality;
  const { plain, featuredBaseMultiplier } = config;
  const positive = value => Number.isFinite(value) && value > 0;
  if (config.version !== 1 || !affixQuality || !positive(featuredBaseMultiplier) || !positive(plain?.baseMultiplier)) {
    throw Error('武器の製作設定に対応していません。');
  }

  const recipes = new Map();
  function register(id, gold, materials, baseMultiplier, options = {}) {
    const def = data.individualEquipment.definitions.get(id);
    const amounts = parseAmounts(materials);
    const fixedEffects = Object.entries(options.fixedEffects ?? {});
    const hasFeature = def?.addedElement || Object.keys(def?.intrinsicEffects ?? {}).length > 0 || fixedEffects.length > 0;
    if (def?.slot !== 'weapon' || recipes.has(id)
        || !Number.isSafeInteger(gold) || gold < 0
        || (options.weaponBase != null && !positive(options.weaponBase))
        || amounts.length !== new Set(amounts.map(part => part.id)).size
        || amounts.some(({ id, count }) => !data.materials.has(id) || !Number.isSafeInteger(count) || count < 1)
        || (options.genericMaterials ? amounts.length > 0 || hasFeature : amounts.length === 0 || !hasFeature)
        || fixedEffects.some(([key, value]) => !data.affixV2.registry.get(key)?.supported
          || !positive(value) || Object.hasOwn(def.intrinsicEffects, key))) {
      throw Error('武器の製作レシピが不正：' + id);
    }
    recipes.set(id, { id, gold, materials, baseMultiplier, affixQuality, weaponCrafting: true, ...options });
  }

  for (const id of plain.ids) {
    const star = data.individualEquipment.definitions.get(id)?.star;
    const gold = plain.goldByStar?.[star] ?? plain.gold;
    register(id, gold, '', plain.baseMultiplier, { genericMaterials: true });
  }
  for (const [id, gold, materials, fixedEffects, weaponBase] of config.featuredRecipes) {
    register(id, gold, materials, featuredBaseMultiplier, { fixedEffects, weaponBase });
  }
  for (const [id] of config.weapons) {
    if (!recipes.has(id)) throw Error('追加武器の製作レシピがありません：' + id);
  }
  const healingStaffMnd = new Map();
  for (const [star, values, ids] of config.healingStaffMnd ?? []) {
    if (values.length !== 3 || !values.every((value, i) =>
      Number.isSafeInteger(value) && value > (values[i - 1] ?? 0))) {
      throw Error(`回復杖のMND設定が不正：★${star}`);
    }
    for (const id of ids) {
      const def = data.individualEquipment.definitions.get(id);
      if (def?.kind !== 'staff' || def.star !== star || healingStaffMnd.has(id)
          || !(recipes.has(id) || data.map1Crafting.recipes.has(id))) {
        throw Error(`回復杖のMND設定が不正：${id}`);
      }
      healingStaffMnd.set(id, values);
    }
  }
  data.weaponCrafting = recipes;
  data.healingStaffMnd = healingStaffMnd;
}
