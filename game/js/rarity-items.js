import { RARITY_FIRST_IDS, rarityFirstQualityRange } from './rarity-first.js?v=ultimate-rarity-2';

export const PROMOTION_CRYSTAL_ID = 'rarity_promotion_crystal';
export const QUALITY_CRYSTALS = Object.freeze({
  rarity_crystal_epic: 'epic',
  rarity_crystal_legendary: 'legendary',
  rarity_crystal_artifact: 'artifact',
  rarity_crystal_origin: 'origin',
});
export const RARITY_CRYSTAL_IDS = Object.freeze([...Object.keys(QUALITY_CRYSTALS), PROMOTION_CRYSTAL_ID]);
export const isRarityCrystal = id => RARITY_CRYSTAL_IDS.includes(id);

export function validCrystalDropRates(rates) {
  return rates && RARITY_CRYSTAL_IDS.every(id => Array.isArray(rates[id]) && rates[id].length === 2
    && rates[id].every(value => Number.isFinite(value) && value >= 0 && value <= 1));
}

export function crystalDropSnapshot(data) {
  const rates = data.balance?.loot_refresh?.rarityCrystalDrops;
  if (!rates) return undefined;
  if (!validCrystalDropRates(rates) || RARITY_CRYSTAL_IDS.some(id => !data.materials.has(id)))
    throw Error('魔晶石の戦利品設定が不正です。');
  return Object.fromEntries(RARITY_CRYSTAL_IDS.map(id => [id, [...rates[id]]]));
}

// 一戦につき各品1回のみ。旧遠征には後から付与しない。
export function rollRarityCrystals(snapshot, roles, rng) {
  if (!roles.length || !validCrystalDropRates(snapshot?.rarityCrystalDrops)) return [];
  const boss = roles.some(role => ['midboss', 'boss', 'bounty'].includes(role));
  return RARITY_CRYSTAL_IDS.filter(id => rng() < snapshot.rarityCrystalDrops[id][boss ? 1 : 0]);
}

export function crystalQualityPosition(id, rng) {
  if (!Object.hasOwn(QUALITY_CRYSTALS, id)) throw Error('指定できない魔晶石です。');
  const [low, high] = rarityFirstQualityRange(QUALITY_CRYSTALS[id]);
  const u = rng();
  if (!Number.isFinite(u) || u < 0 || u >= 1) throw Error('抽選値が不正です。');
  return Math.min(high - Number.EPSILON, low + (high - low) * u);
}

export function nextGearRarity(gear) {
  const index = RARITY_FIRST_IDS.indexOf(gear?.rarity);
  return index >= 0 ? RARITY_FIRST_IDS[index + 1] : undefined;
}
