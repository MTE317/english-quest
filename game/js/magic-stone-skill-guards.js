import { GUARD_CODES, GUARD_EFFECTS, GUARD_ROWS } from './magic-stone-skill-guard-data-v895.js';
import { magicStoneCatalog } from './magic-stone-catalog.js';
const index=new Map(GUARD_EFFECTS.map((id,i)=>[id,i]));
if(index.size!==magicStoneCatalog.listEffects().length || GUARD_EFFECTS.some(id=>!magicStoneCatalog.effect(id)) ||
  Object.keys(GUARD_ROWS).length!==896 || !Object.hasOwn(GUARD_ROWS,'NORMAL') ||
  Object.values(GUARD_ROWS).some(row=>row.length!==index.size || [...row].some(code=>!Object.hasOwn(GUARD_CODES,code))))
  throw new Error('魔石技能判定表が不正です。');

/** A static eligibility mode is NOT runtime permission. B-5.2+ validates the actual packet. */
export function magicStoneGuard(skillId,effectId) {
  if (!Object.hasOwn(GUARD_ROWS,skillId) || !index.has(effectId)) return 'N';
  return GUARD_CODES[GUARD_ROWS[skillId][index.get(effectId)]]??'N';
}
export const isKnownMagicStoneSkill = id => Object.hasOwn(GUARD_ROWS,id);
