import { weaponHandsForGeneration } from './equipment-rulebook.js?v=equipment-generation-1';
// 装備・おすすめ・戦闘で共有する二刀流条件。能力値や攻撃倍率は扱わない。
export const DUAL_WIELD_TYPES = Object.freeze(['sword', 'katana', 'dagger', 'axe', 'hammer', 'gun']);

/** 持ち方の唯一の参照口。個別装備の振り分け導入時はここを拡張する。 */
export function weaponHands(data, def, generation) {
  return weaponHandsForGeneration(data, def, generation);
}

/** 習得とパッシブセットの両方が必要。転職・主武器の種類では権利を失わない。 */
export function dualWieldTypes(data, member) {
  const types = new Set();
  for (const id of member.loadout?.passives ?? []) {
    const skill = data.skills?.get(id);
    if (skill?.kind !== 'passive' || !(member.learned ?? []).includes(id)) continue;
    for (const kind of skill.effect?.dual_wield_types ?? []) {
      if (DUAL_WIELD_TYPES.includes(kind)) types.add(kind);
    }
  }
  return types;
}

export function dualWieldCheck(data, member, main, sub) {
  if (!main || main.slot !== 'weapon') return { ok: false, reason: '先に武器の枠に装備する' };
  if (sub?.slot !== 'weapon') return { ok: false, reason: '二刀流には武器が必要' };
  if (weaponHands(data, main, member.equipmentRulesGeneration) !== 1 || weaponHands(data, sub, member.equipmentRulesGeneration) !== 1) {
    return { ok: false, reason: '二刀流には両方とも片手武器が必要' };
  }
  if ([main, sub].some(def => !DUAL_WIELD_TYPES.includes(def.kind) || !(def.equipmentSchema==='fixed-equipment-v1'?def.fixedTraits.dual_eligible:data.weaponTypes.get(def.kind)?.dualWield))) {
    return { ok: false, reason: 'この武器は二刀流に対応していない' };
  }
  const allowed = dualWieldTypes(data, member);
  const missing = [...new Set([main.kind, sub.kind])].filter(kind => !allowed.has(kind));
  if (missing.length) {
    const names = missing.map(kind => `二刀流（${data.weaponTypes.get(kind)?.name ?? kind}）`).join('・');
    // 現行の二刀流マスターは解放済みの二刀流を強化するだけ。旧比較版のみ全種解放。
    const alternative = data.currentSkillCatalogOnly ? '' : '、または二刀流マスター';
    return { ok: false, reason: `${names}${alternative}を習得してセットする必要がある` };
  }
  return { ok: true, reason: '' };
}
