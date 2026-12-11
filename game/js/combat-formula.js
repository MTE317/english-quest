// Versioned verification rules. No normal game entry point supplies this configuration.
export const COMBAT_FORMULA_MODES = Object.freeze(['A', 'B', 'C', 'C50']);
const PHYSICAL = new Set(['slash', 'pierce', 'blunt']);
export const isPhysicalElement = id => PHYSICAL.has(id);
export function readCombatFormula(battle) {
  const rule = battle?.combatFormula;
  return rule?.mode === 'split' && COMBAT_FORMULA_MODES.includes(rule.equipmentElements) ? rule : null;
}
export function normalizeAttackElements(ids) {
  const elements = [...new Set(ids.filter(Boolean))].filter(id => id !== 'none');
  return elements.length ? elements : ['none'];
}
export function weaponSkillElements(mode, skill, added, native) {
  return normalizeAttackElements(mode === 'A' ? skill : mode === 'B' ? [...skill, ...added] : [...skill, ...added, ...native]);
}
// De-duplicate within each source, then combine the sources by weight. 'none'
// survives only when neither source supplies a concrete element.
export function weaponSkillShares(weapon, skill) {
  const real = ids => normalizeAttackElements(ids).filter(id => id !== 'none');
  const w = real(weapon), s = real(skill);
  if (!w.length && !s.length) return new Map([['none', 1]]);
  const shares = new Map();
  for (const [ids, weight] of [[w, s.length ? 0.5 : 1], [s, w.length ? 0.5 : 1]]) {
    for (const id of ids) shares.set(id, (shares.get(id) ?? 0) + weight / ids.length);
  }
  return shares;
}
export function affinityAverage(elements, rate, shares) {
  if (shares) return [...shares].reduce((sum, [id, share]) => sum + rate(id) * share, 0);
  const ids = normalizeAttackElements(elements);
  return ids.reduce((sum, id) => sum + rate(id), 0) / ids.length;
}
export function splitAffinityLabel(value) {
  if (value >= 2 - 1e-12) return 'strongWeak';
  if (value >= 1.5 - 1e-12) return 'weak';
  if (value <= 0) return 'immune';
  if (value <= 0.5 + 1e-12) return 'resist';
  return 'normal';
}
// Resolve the shares after rolling accuracy, critical and variance once for the hit.
export function splitDamage(attack, elements, contribution, shares) {
  if (shares) return [...shares].reduce((sum, [id, share]) => sum + attack * share * contribution(id, isPhysicalElement(id)), 0);
  const ids = normalizeAttackElements(elements);
  const share = attack / ids.length;
  return ids.reduce((sum, id) => sum + share * contribution(id, isPhysicalElement(id)), 0);
}
export const defenseFactor = defense => 100 / (100 + Math.max(0, defense));
export const REFERENCE_DEFAULTS = Object.freeze({
  str: ['common', .75], dex: ['common', .75], mag: ['spell', 1], mnd: ['spell', .5],
  def: ['common', 0], res: ['common', 0], spd: ['common', .5], luk: ['common', .5],
  hp: ['common', 0], mp: ['common', 0],
});
export function referenceEquipment({ weights = {}, equipment }) {
  if (equipment != null) return equipment;
  const used = Object.keys(weights).filter(key => weights[key] > 0);
  if (used.length > 1) throw new TypeError('Mixed attack abilities require explicit equipment support');
  return REFERENCE_DEFAULTS[used[0]] ?? [];
}
export function attackReference(profile, stats, supplemental) {
  const { weights = {} } = profile;
  if (Object.keys(weights).some(key => !Object.hasOwn(REFERENCE_DEFAULTS, key) && key !== 'weaponAbility')
      || Object.values(weights).some(value => !Number.isFinite(value) || value < 0)
      || Math.abs(Object.values(weights).reduce((sum, value) => sum + value, 0) - 1) > 1e-9) {
    throw new TypeError('Invalid attack ability weights');
  }
  const referenced = Object.entries(weights).reduce((sum, [stat, ratio]) => sum + ratio * (stats[stat] ?? 0), 0);
  const [type, share] = referenceEquipment(profile);
  if (!Object.hasOwn(supplemental, type) || !Number.isFinite(share) || share < 0) throw new TypeError('Invalid equipment support');
  return referenced + supplemental[type] * share;
}
