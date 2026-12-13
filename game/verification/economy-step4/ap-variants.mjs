// STEP4 verification only. Apply after native settlement (including KO eligibility).
export const apVariants = ['A','B','C','D','E','F'];
const lateMultiplier = [1,1,1,1,.9,.8,.7,.6];
const alternativeSteps = [10,15,30,45];

export function apAward(native, star, variant = 'A') {
  if (!apVariants.includes(variant)) throw new RangeError(`Unknown AP arm: ${variant}`);
  if (!Number.isSafeInteger(native) || native < 0 || !Number.isInteger(star) || star < 1 || star > 7)
    throw new RangeError('Invalid AP payout or public dungeon star');
  switch (variant) {
    case 'B': return Math.round(native * .75);
    case 'C': return Math.round(native * .5);
    case 'D': return Math.round(native * lateMultiplier[star]);
    case 'F': return star >= 4 && native > 20 ? 20 + Math.round((native - 20) * .5) : native;
    default: return native;
  }
}

export function withApCosts(data, variant = 'A') {
  if (!apVariants.includes(variant)) throw new RangeError(`Unknown AP arm: ${variant}`);
  if (variant !== 'E') return data;
  for (const [id, skill] of data.skills) {
    if (!skill.skillRefreshVersion) continue;
    data.skills.set(id, {...skill,effect:{...skill.effect,
      levels:skill.effect.levels.map((row,i)=>({...row,ap:alternativeSteps[i]}))}});
  }
  return data;
}
