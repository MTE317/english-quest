import {runtimeEquipmentDefinition} from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
// 装備条件は習得・セットを制限しない。発動・表示・おすすめで共有する。
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
export const SHIELD_NAMES = Object.freeze({small_shield:'小盾',shield:'盾',great_shield:'大盾'});
export function equippedShieldType(data, member) {
  const main = runtimeEquipmentDefinition(data,member.equip?.weapon);
  const sub = runtimeEquipmentDefinition(data,member.equip?.offhand);
  return weaponHands(data,main,member.equipmentRulesGeneration) === 1 && sub?.slot === 'shield' && SHIELD_NAMES[sub.kind] ? sub.kind : null;
}
export function shieldConditionText(skill) {
  if (skill?.effect?.rules?.requires_shield && !skill.effect.offhand_types?.length) return '盾系全般';
  const types = skill?.effect?.offhand_types ?? [];
  return types.length === 3 ? '盾系全般' : types.map(id=>SHIELD_NAMES[id]??id).join('・');
}
export function skillEquipmentBlock(data, member, skill) {
  const effect = skill?.effect ?? {};
  const types = effect.offhand_types;
  if (effect.rules?.requires_shield && runtimeEquipmentDefinition(data,member.equip?.offhand)?.slot !== 'shield') return '盾の装備が必要';
  if (types?.length && !types.includes(equippedShieldType(data,member))) return `${shieldConditionText(skill)}が必要`;
  const allowed = effect.weapons?.length ? effect.weapons : effect.require_weapon ? [effect.require_weapon] : [];
  const kind = runtimeEquipmentDefinition(data,member.equip?.weapon)?.kind ?? 'unarmed';
  if (!allowed.length || allowed.includes(kind) || kind === 'unarmed' && allowed.includes('none')) return '';
  return `${allowed.map(id=>['none','unarmed'].includes(id)?'素手':data.weaponTypes?.get(id)?.name??id).join('・')}が必要`;
}
// レベル解決後に元データから一度だけ加算する。盾適性はDEF側で適用済み。
export function applyShieldBonus(data, member, skill) {
  if (!skill.effect?.shield_bonus) return skill;
  const type = equippedShieldType(data,member);
  if (!type) return skill;
  const effect = structuredClone(skill.effect);
  for (const [path, values] of Object.entries(effect.shield_bonus)) {
    const amount = values[type] ?? 0;
    const keys = path.split('.');
    let obj = effect;
    for (const key of keys.slice(0,-1)) obj = (obj[key] ??= {});
    const key = keys.at(-1);
    obj[key] = Number(((obj[key] ?? 0) + amount).toFixed(8));
  }
  return {...skill,effect};
}
export function shieldRecommendationBonus(data, member, skills) {
  let score = 0;
  for (const skill of skills) {
    if (skillEquipmentBlock(data,member,skill)) continue;
    if (skill.effect?.offhand_types?.length) score += 8;
    const type = equippedShieldType(data,member);
    for (const values of Object.values(skill.effect?.shield_bonus ?? {})) score += (values[type] ?? 0)*30;
  }
  return score;
}
