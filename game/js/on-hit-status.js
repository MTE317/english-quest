// Per normal attack, each contributing hit has already been resolved. A single
// roll per status avoids extra applications, RNG draws, or refreshes.
export const ON_HIT_STACKING_GENERATION = 1;
export const activeOnHitStacking = data =>
  data.affixV2?.onHitStacking?.enabled === true && data.affixV2.onHitStacking.generation === ON_HIT_STACKING_GENERATION ? ON_HIT_STACKING_GENERATION : 0;

export function normalOnHitRates(sources, { mode = 'maximum', singleCap, caps = {}, defaultCap = singleCap }) {
  const grouped = new Map();
  for (const [id, value] of sources) {
    const rate = Math.min(singleCap, value);
    if (!(rate > 0)) continue;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(rate);
  }
  const maxima = [...grouped].map(([id, rates]) => [id, Math.max(...rates)]);
  if (mode === 'maximum') return maxima.sort((a, b) => b[1] - a[1]).slice(0, 1);
  return maxima.map(([id, max]) => {
    const rates = grouped.get(id);
    const combined = mode === 'independent'
      ? 1 - rates.reduce((miss, rate) => miss * (1 - rate), 1)
      : rates.reduce((total, rate) => total + rate, 0);
    // A cap limits stacking, not the value of one existing named effect.
    return [id, Math.min(Math.max(max, caps[id] ?? defaultCap), combined)];
  });
}
