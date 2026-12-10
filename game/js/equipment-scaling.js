// 本番の★ごとの基準値は equipment_tiers.csv。
export function equipmentTier(data, star) {
  if (star === 0 && data.equipmentTiers?.has(0)) return data.equipmentTiers.get(0);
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
export const isFlatEquipmentEffect = key => FLAT_EQUIPMENT_EFFECTS.has(key);
export function equipmentEffectValue(key, value) {
  return isFlatEquipmentEffect(key) ? ceilEquipmentValue(value) : value;
}

export function accessoryEnhancementProfile(data, def) {
  const rule = data.balance?.accessory_enhancement;
  const entry = def.slot === 'accessory' && rule?.[def.kind];
  const index = def.star - 1;
  if (!entry || entry.base[index] == null) return null;
  return { stat: entry.stat, base: entry.base[index], step: entry.step[index], rule };
}

function accessoryValue({ base, step, rule, resistant }, level) {
  const middle = Math.ceil(step * rule.midStepMultiplier);
  const late = Math.ceil(step * rule.lateStepMultiplier);
  const normal = n => base + Math.min(n, 3) * step
    + Math.max(0, Math.min(n, 7) - 3) * middle + Math.max(0, n - 7) * late;
  if (!resistant) return normal(level);
  const scaled = n => Math.floor(normal(n) * rule.resistanceStatMultiplier);
  let value = Math.max(1, scaled(0));
  for (let n = 1; n <= level; n++) value = Math.max(value + 1, scaled(n));
  return value;
}

/** 整数化しても性能が伸びない段階では、主能力に1を加える。 */
export function enhancedEquipmentValues(data, raw, level, primary, accessory = null) {
  const rate = Number(data.balance?.enhance_value_per_level ?? 0.1);
  const entries = Object.entries(raw);
  const scaled = (key, value, n) => key === accessory?.stat ? accessoryValue(accessory, n)
    : ceilEquipmentValue(value > 0 ? value * (1 + rate * n) : value);
  const values = Object.fromEntries(entries.map(([key, value]) => [key, scaled(key, value, level)]));
  if (!primary || !level || accessory || raw[primary] * rate >= 1) return values;

  // 副能力も含めて前段階の実効値と比べる。途中で加えた1は以降も維持する。
  let previous = Object.fromEntries(entries.map(([key, value]) => [key, scaled(key, value, 0)]));
  for (let n = 1; n <= level; n++) {
    const next = Object.fromEntries(entries.map(([key, value]) => [key, Math.max(previous[key], scaled(key, value, n))]));
    if (entries.every(([key]) => next[key] === previous[key])) next[primary]++;
    previous = next;
  }
  return previous;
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
  if (gear?.dropRefresh) return gear.dropBaseMultiplier ?? 1;
  return gear?.crafted || def?.recipeId
    ? Number(data.balance?.crafting?.base_multiplier ?? 1)
    : rarityBonus(data, gear?.rarity).base;
}
