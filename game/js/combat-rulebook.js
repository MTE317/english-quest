// #281 v2 is staged, while the unversioned CSV still serves old saves and battles.
export const LEGACY_COMBAT = 0;
export const DEX_COMBAT = 1;
export const LEGACY_STATS = Object.freeze(['hp', 'mp', 'str', 'mag', 'def', 'res', 'spd', 'luk']);
export const DEX_STATS = Object.freeze(['hp', 'mp', 'str', 'dex', 'mag', 'def', 'res', 'spd', 'luk']);
export const MND_HEALING = 1;
const WEAPON_STATS = ['str', 'dex', 'mag'];

export function installCombatRulebook(data, config) {
  if (!config) return;
  if (![LEGACY_COMBAT, DEX_COMBAT].includes(config.activeGeneration)) throw new Error('戦闘規則の世代が不正');
  const healing = config.healing;
  if (healing && (![0, MND_HEALING].includes(healing.activeGeneration)
    || !['base','gradeBase','gradePerLevel'].every(key => Number.isFinite(healing[key]) && healing[key] > 0)
    || !['weaponShare','weaponCap'].every(key => Number.isFinite(healing[key]) && healing[key] >= 0 && healing[key] <= 1)))
    throw new Error('戦闘規則のMND・回復補助の設定が不正');
  const expectedJobs = new Set(data.jobsById.keys());
  const jobGrades = new Map();
  if (!Array.isArray(config.jobGrades)) throw new Error('戦闘規則の職一覧が不正');
  for (const { id, grades } of config.jobGrades) {
    if (!expectedJobs.delete(id)) throw new Error(`戦闘規則の職IDが不明または重複: ${id}`);
    if (!grades || Object.keys(grades).length !== DEX_STATS.length ||
      DEX_STATS.some(stat => !['A', 'B', 'C', 'D'].includes(grades[stat]))) {
      throw new Error(`戦闘規則の職能力が不正: ${id}`);
    }
    jobGrades.set(id, Object.freeze({ ...grades }));
  }
  if (expectedJobs.size) throw new Error(`戦闘規則の職能力が不足: ${[...expectedJobs].join(', ')}`);
  const mndGrades = new Map();
  if (healing) {
    if (!Array.isArray(healing.jobGrades)) throw new Error('戦闘規則のMND職一覧が不正');
    for (const row of healing.jobGrades) {
      const [id, grade] = Array.isArray(row) ? row : [];
      if (row?.length !== 2 || !jobGrades.has(id) || mndGrades.has(id) || !['A','B','C','D'].includes(grade))
        throw new Error(`戦闘規則のMND職能力が不正: ${id}`);
      mndGrades.set(id, grade);
    }
    if (mndGrades.size !== jobGrades.size) throw new Error('戦闘規則のMND職能力が不足');
  }

  const expectedWeapons = new Set(data.weaponTypes.keys());
  const weaponWeights = new Map();
  for (const [id, weights] of Object.entries(config.weaponWeights ?? {})) {
    if (!expectedWeapons.delete(id) || !weights || Object.keys(weights).length !== WEAPON_STATS.length ||
      WEAPON_STATS.some(stat => !Number.isFinite(weights[stat]) || weights[stat] < 0 || weights[stat] > 1) ||
      Math.abs(WEAPON_STATS.reduce((sum, stat) => sum + weights[stat], 0) - (id === 'gun' ? 0.5 : 1)) > 1e-9) {
      throw new Error(`戦闘規則の武器依存率が不正: ${id}`);
    }
    weaponWeights.set(id, Object.freeze({ ...weights }));
  }
  if (expectedWeapons.size) throw new Error(`戦闘規則の武器依存率が不足: ${[...expectedWeapons].join(', ')}`);
  const { base, gradeBase, gradePerLevel } = config.dexGrowth ?? {};
  if (![base, gradeBase, gradePerLevel].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('戦闘規則のDEX成長が不正');
  }
  const weaponBalance = config.weaponBalance;
  const types = new Map(), baseTypes = new Map();
  const numericWeaponKeys = ['power', 'spell', 'spd', 'crit', 'accuracy', 'pierce', 'resFromSpell', 'mpFromSpell', 'normalAll'];
  for (const row of weaponBalance?.types ?? []) {
    if (!weaponWeights.has(row.id) || types.has(row.id) || !numericWeaponKeys.every(key => Number.isFinite(row[key]))
      || row.power <= 0 || row.spell < 0 || row.spd <= -1 || numericWeaponKeys.slice(3).some(key => row[key] < 0 || row[key] > 1)
      || !Array.isArray(row.hits) || !row.hits.length || !row.hits.every(hit => Number.isFinite(hit) && hit > 0)) {
      throw new Error(`戦闘規則の武器性能が不正: ${row.id}`);
    }
    types.set(row.id, Object.freeze({ ...row, hits: Object.freeze([...row.hits]) }));
    // #289: retain power, spell and SPD; categorical extras are absent,
    // not a fallback to the legacy CSV.
    baseTypes.set(row.id,Object.freeze({id:row.id,power:row.power,spell:row.spell,spd:row.spd,
      hits:Object.freeze([1]),accuracy:0,crit:0,pierce:0,resFromSpell:0,mpFromSpell:0,normalAll:0}));
  }
  const { armorRates, armorDivisor, equipmentFloor, equipmentCeiling, escapeProposal } = weaponBalance?.speed ?? {};
  if (types.size !== weaponWeights.size || !(weaponBalance.twoHandBase >= 1) || !Number.isFinite(weaponBalance.twoHandBase)
    || !(weaponBalance.secondHand > 0 && weaponBalance.secondHand <= 1)
    || !['heavy', 'medium', 'light', 'none'].every(id => Number.isFinite(armorRates?.[id]))
    || !(armorDivisor >= 1 && equipmentFloor > 0 && equipmentFloor < equipmentCeiling)
    || !['small', 'standard', 'large'].every(id => Number.isFinite(weaponBalance.shields?.[id]?.defFactor)
      && Number.isFinite(weaponBalance.shields?.[id]?.spd))
    || !['spdRatioCoefficient', 'lukNormalizedCoefficient', 'levelDifferenceCoefficient', 'min', 'max'].every(key => Number.isFinite(escapeProposal?.[key]))
    || !(escapeProposal.min >= 0 && escapeProposal.min < escapeProposal.max && escapeProposal.max <= 1)) {
    throw new Error('戦闘規則の装備・速度設定が不正');
  }
  data.combatRulebook = Object.freeze({
    activeGeneration: config.activeGeneration, healing: healing ? Object.freeze({ ...healing, jobGrades: mndGrades }) : null, jobGrades, weaponWeights, weaponBalance: { ...weaponBalance, types, baseTypes }, dexGrowth: Object.freeze({ base, gradeBase, gradePerLevel }),
  });
}

// Old saves do not have a tag. The tag is stamped only at a safe town boundary
// when launch migration is installed, not merely because the data was loaded.
export function memberCombatGeneration(data, member) {
  return data.combatRulebook?.activeGeneration === DEX_COMBAT &&
    member?.combatRulesGeneration === DEX_COMBAT ? DEX_COMBAT : LEGACY_COMBAT;
}

export function battleCombatGeneration(data, battle) {
  return memberCombatGeneration(data, battle);
}

export const activeHealingGeneration = data => data.combatRulebook?.healing?.activeGeneration ?? 0;
export const usesMndHealing = (data, context) => activeHealingGeneration(data) === MND_HEALING
  && context?.healingRulesGeneration === MND_HEALING;

export function playerStatKeys(generation, includeMnd = false) {
  const keys = generation === DEX_COMBAT ? DEX_STATS : LEGACY_STATS;
  if (!includeMnd) return keys;
  const i = keys.indexOf('mag') + 1;
  return [...keys.slice(0, i), 'mnd', ...keys.slice(i)];
}

/** Unrounded ability contribution shared across combat, previews and recommendations. No weapon P here. */
export function weaponAbilityContribution(data, stats, weaponType) {
  if (!weaponType) return stats.str; // unarmed remains STR
  const weights = weaponType.fixedReference ?? data.combatRulebook.weaponWeights.get(weaponType.id);
  if (!weights) throw new Error(`戦闘規則の武器依存率がない: ${weaponType.id}`);
  const weighted = WEAPON_STATS.reduce((sum, key) => sum + stats[key] * weights[key], 0);
  // #279 supersedes the provisional book 1.10 trait and gun's old STR multiplier.
  return weighted;
}

export function stagedWeaponBalance(data, kind, generation, baseOnly=false) {
  if(generation!==DEX_COMBAT||!kind)return null;
  const balance=data.combatRulebook.weaponBalance;
  return (baseOnly?balance.baseTypes:balance.types).get(kind);
}

export function normalizedFleeBase(data, allySpd, enemySpd, luk, allyLv, enemyLv) {
  const p = data.combatRulebook.weaponBalance.speed.escapeProposal;
  return .5 + p.spdRatioCoefficient * (allySpd - enemySpd) / Math.max(20, enemySpd)
    + p.lukNormalizedCoefficient * luk / (20 + 6 * allyLv) + p.levelDifferenceCoefficient * (allyLv - enemyLv);
}
