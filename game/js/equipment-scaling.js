// 本番の★ごとの基準値は equipment_tiers.csv。
export function equipmentTier(data, star) {
  const s = Math.max(1, Math.min(12, Number(star) || 1));
  const row = data.equipmentTiers?.get(s);
  if (row) return row;
  // 基準値テーブルを持たない旧データや小さなテスト用データには旧基準を使う。
  const midpoint = 10 * s - 4.5;
  return { weaponBase: 8 + 1.6 * midpoint, armorBase: 6 + 1.3 * midpoint,
    spellLevelBase: midpoint, fixedDamageBase: 20 + 6 * midpoint,
    affixScale: 1 + midpoint / 12, enhanceBase: 20 + 4 * midpoint };
}

/** 倍率を掛けた結果が整数をごくわずかに超える浮動小数点誤差を吸収する。 */
export function ceilEquipmentValue(value) {
  const lower = Math.floor(value);
  return value - lower <= 4 * Number.EPSILON * Math.abs(value) ? lower : Math.ceil(value);
}

const FLAT_EQUIPMENT_EFFECTS = new Set(['HP', 'MP', 'STR', 'DEX', 'MAG', 'DEF', 'RES', 'SPD', 'LUK']);
export function equipmentEffectValue(key, value) {
  return FLAT_EQUIPMENT_EFFECTS.has(key) ? ceilEquipmentValue(value) : value;
}

/** A crafted rating is separate from the saved rarity used by legacy item rules. */
export function gearRarity(gear) {
  return gear.craftRating?.rarity ?? gear.rarity ?? 'common';
}

export function gearRarityLabel(data, rarity) {
  // 旧方式の装備は、現行の等級を割り当てずに表示する。
  return rarity === 'unique' ? '未評価' : data.rarityTable?.find(row => row.id === rarity)?.name ?? rarity;
}

export function rarityBonus(data, rarity) {
  const row = data.rarityTable?.find((entry) => entry.id === rarity);
  return { base: row?.baseMul ?? 1, effect: row?.effectMul ?? 1 };
}

/** 製作品は明示された基礎倍率を使う。レアリティ倍率と二重に掛けない。 */
export function equipmentBaseMultiplier(data, def, gear) {
  if (def?.slot === 'weapon' && Number.isFinite(gear?.craftBaseMultiplier) && gear.craftBaseMultiplier > 0) {
    return gear.craftBaseMultiplier;
  }
  return gear?.crafted || def?.recipeId
    ? Number(data.balance?.crafting?.base_multiplier ?? 1)
    : rarityBonus(data, gear?.rarity).base;
}
