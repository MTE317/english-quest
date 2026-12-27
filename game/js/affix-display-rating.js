import { isAffixV4Gear } from './affix-design-v4.js';
import { rarityFirstGear, rarityFirstQuality } from './rarity-first.js?v=ultimate-rarity-2';
import { AFFIX_V2, affixNumericRule, affixV2CommonBasis } from './affix-rulebook-v2.js?v=alchemy-loot-1';

const TIERS = [
  [0, 'common'],
  [0.35, 'uncommon'],
  [0.55, 'rare'],
  [0.70, 'epic'],
  [0.82, 'legendary'],
  [0.92, 'artifact'],
  [0.98, 'origin'],
];

/** 製作品の数値付与を、強化前の値が元の抽選範囲で占める位置で表示評価する。 */
export function affixDisplayRating(data, def, gear, key) {
  if(isAffixV4Gear(gear))return;
  if (rarityFirstGear(gear)) return gear.affixOrigins?.[key]==='common' ? rarityFirstQuality(gear.affixPositions?.[key]) : undefined;
  if (gear.effectSchema !== AFFIX_V2 || !gear.craftRating || gear.affixOrigins?.[key] !== 'common') return;
  const row = affixNumericRule(data, def, key);
  const raw = gear.affixes?.[key];
  if (!row?.numeric || !row.common || row.max <= row.min || !Number.isFinite(raw)) return;
  const basis = affixV2CommonBasis(data, def, row, 'common');
  const workshopMultiplier = basis.workshopScale
    ? gear.affixValueContext?.[key]?.workshopMultiplier ?? gear.affixContext?.workshopMultiplier
    : 1;
  const scale = basis.scale * basis.rarity * workshopMultiplier;
  if (!Number.isFinite(scale) || scale <= 0) return;
  const position = Math.max(0, (raw / scale - basis.min) / (basis.max - basis.min));
  return TIERS.findLast(([minimum]) => position + 1e-10 >= minimum)?.[1];
}
