import { usesAffixV2 } from './affix-rulebook-v2.js?v=equipment-enhancement-1';
import { affixSum } from './character.js?v=equipment-enhancement-1';

export const affixBattleV2 = (data, battle) => usesAffixV2(data, battle.affixRulesGeneration ?? 0);
export const affixBattleLimit = (data, key) => data.affixV2.combatLimits[key] / 100;
export const equipmentRate = (data, member, id) => affixSum(member,id,data,{includeFixed:false}) / 100;

export function cappedEquipmentRate(data, member, id) {
  const cap=data.affixV2?.registry.get(id)?.cap;
  return Math.max(0,Math.min(cap == null ? Infinity:cap/100,equipmentRate(data,member,id)));
}

// Raw shield generation only. Callers still apply replacement/total shield caps.
export function generatedShieldAmount(data,battle,caster,amount) {
  return affixBattleV2(data,battle) ? amount*(1+cappedEquipmentRate(data,caster,'SHIELD_POWER')) : amount;
}

export function receivedSpellHealing(data,battle,target,amount) {
  return affixBattleV2(data,battle) ? amount*(1+cappedEquipmentRate(data,target,'HEAL_RECEIVED')) : amount;
}
