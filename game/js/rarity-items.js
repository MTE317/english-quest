import { affixV4Active } from './affix-design-v4.js';
import { RARITY_FIRST_IDS, rarityFirstQualityRange } from './rarity-first.js?v=ultimate-rarity-2';

export const PROMOTION_CRYSTAL_ID = 'rarity_promotion_crystal';
export const TRANSFER_CRYSTAL_ID = 'rarity_transfer_crystal';
export const AFFIX_TRANSFER_GOLD = 10000;
export const QUALITY_CRYSTALS = Object.freeze({
  rarity_crystal_epic: 'epic',
  rarity_crystal_legendary: 'legendary',
  rarity_crystal_artifact: 'artifact',
  rarity_crystal_origin: 'origin',
});
const ORIGINAL_CRYSTAL_IDS = Object.freeze([...Object.keys(QUALITY_CRYSTALS), PROMOTION_CRYSTAL_ID]);
export const RARITY_CRYSTAL_IDS = Object.freeze([...ORIGINAL_CRYSTAL_IDS, TRANSFER_CRYSTAL_ID]);
export const isRarityCrystal = id => RARITY_CRYSTAL_IDS.includes(id);

export function validCrystalDropRates(rates) {
  // 旧遠征は通常・ボスの2列。新規遠征は賞金首専用の3列目も保存する。
  const width = rates?.[ORIGINAL_CRYSTAL_IDS[0]]?.length;
  if (width !== 2 && width !== 3) return false;
  const valid = id => Array.isArray(rates[id]) && rates[id].length === width
    && rates[id].every(value => Number.isFinite(value) && value >= 0 && value <= 1);
  return rates && ORIGINAL_CRYSTAL_IDS.every(valid)
    && (!Object.hasOwn(rates, TRANSFER_CRYSTAL_ID) || valid(TRANSFER_CRYSTAL_ID));
}

export function crystalDropSnapshot(data) {
  const rates = data.balance?.loot_refresh?.rarityCrystalDrops;
  if (!rates) return undefined;
  if (!validCrystalDropRates(rates) || !Object.hasOwn(rates, TRANSFER_CRYSTAL_ID) || (!affixV4Active(data)&&RARITY_CRYSTAL_IDS.some(id => !data.materials.has(id))))
    throw Error('魔晶石の戦利品設定が不正です。');
  return Object.fromEntries(RARITY_CRYSTAL_IDS.map(id => [id, [...rates[id]]]));
}

// 一戦につき各品1回のみ。旧遠征には後から付与しない。
export function rollRarityCrystals(snapshot, roles, rng) {
  if (!roles.length || !validCrystalDropRates(snapshot?.rarityCrystalDrops)) return [];
  const rates = snapshot.rarityCrystalDrops;
  const column = roles.includes('bounty') ? rates[ORIGINAL_CRYSTAL_IDS[0]].length - 1
    : roles.some(role => role === 'midboss' || role === 'boss') ? 1 : 0;
  // Snapshots taken before transfer was introduced still roll the original five, in the original order.
  return RARITY_CRYSTAL_IDS.filter(id => Object.hasOwn(rates, id) && rng() < rates[id][column]);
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
