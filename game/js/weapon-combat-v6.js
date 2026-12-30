// Rates are fractions in battle, percentage points on the immutable weapon master.
export function weaponAccuracy(enemy, blind, hitPoints, otherHit = 0) {
  const status = enemy.statuses ?? {};
  const evasion = status.bind || status.sleep || status.freeze ? 0 : enemy.evasion ?? 0;
  const cap = 1 + Math.min(0, hitPoints) / 200;
  return Math.max(0, Math.min(cap, (1 - evasion) * (blind ? .2 : 1) + hitPoints / 100 + otherHit));
}

export function effectiveEvasion(evasion, physicalHit, cap) {
  return Math.max(0, Math.min(cap, Math.min(cap, evasion) - physicalHit));
}

export function sweepMultiplier(percent, count) {
  return Math.min(percent / 100, 1.65 / Math.max(1, count));
}
