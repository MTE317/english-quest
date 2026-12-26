// 治療対象の判定を戦闘とスキル説明で共有する。
export function curedBy(status, name) {
  return String(status?.cure ?? '').split('・').map(value => value.trim()).includes(name);
}

export const isGeneralAilment = id => !['doom','curse','weaken','petrify','statdown'].includes(id);

export const universalCureStatus = status => Boolean(status?.cure?.includes('万能薬'));

export function mysticCureStatus(data, id, rule) {
  return id !== 'petrify' && (Array.isArray(rule.cure)
    ? rule.cure.includes(id) : Boolean(data.statusEffects.get(id)?.cure?.length));
}

const arcanaSpecialStatuses = new Set(['petrify', 'doom', 'curse', 'charm']);
export function arcanaCureStatus(status, rule) {
  return rule.ids ? rule.ids.includes(status.id) : !arcanaSpecialStatuses.has(status.id);
}

export function supportCureIds(data, mode) {
  if (mode === 'doom') return ['doom'];
  const excluded = mode === 'all' ? ['statdown'] : ['statdown', 'petrify', 'doom'];
  return [...data.statusEffects.keys()].filter(id => !excluded.includes(id));
}

export const danceCureIds = Object.freeze([
  'poison', 'toxic', 'burn', 'bleed', 'curse', 'bind', 'fear', 'silence', 'blind', 'confusion', 'charm', 'weaken', 'taunt', 'seal', 'stun',
]);
export const encourageCureIds = Object.freeze(['fear', 'confusion', 'charm', 'taunt']);
export const vegetableDishCureIds = Object.freeze(['poison', 'toxic']);

const medicineDots = Object.freeze(['poison', 'toxic', 'burn', 'bleed']);
const medicineControl = Object.freeze(['sleep', 'paralysis', 'freeze', 'fear', 'silence', 'seal', 'blind', 'confusion', 'stun', 'charm', 'taunt', 'weaken']);
const medicineCombined = Object.freeze([...medicineDots, ...medicineControl]);
const medicineCures = new Map([
  ['apothecary_A02', medicineDots], ['apothecary_A03', medicineControl],
  ['apothecary_A09', medicineCombined], ['apothecary_U01', medicineCombined],
]);
export const medicineCureIds = id => medicineCures.get(id);

/** レベル・世代適用済みのスキルから、その効果で治療可能な状態異常を取得する。 */
export function skillCureStatuses(data, skill) {
  const effect = skill.effect ?? {};
  const rules = effect.rules ?? {};
  const explicitIds = [
    ...(rules.cure_statuses ?? []), ...(rules.cure_before_heal ?? []), ...(rules.soul_cleanse ?? []),
  ];
  if (rules.kaguraCure || rules.f2SelfWard)
    explicitIds.push(...[...data.statusEffects.keys()].filter(isGeneralAilment));
  if (rules.dance_ultimate) explicitIds.push(...danceCureIds);
  if (rules.encourage) explicitIds.push(...encourageCureIds);
  if (rules.trio) explicitIds.push(...(medicineCureIds(skill.id) ?? []));
  if (rules.civic && skill.id === 'cook_A04') explicitIds.push(...vegetableDishCureIds);
  if (rules.support_refresh?.cure) explicitIds.push(...supportCureIds(data, rules.support_refresh.cure));

  const hasMysticCure = rules.mystic && (rules.mystic.cure || rules.mystic.cureCount);
  const hasSaintCure = rules.legendary_final && ['saint_A04', 'saint_A08'].includes(skill.id);
  const hasLegacyCure = !effect.master && ['cure', 'cure_all'].includes(skill.kind);

  const healsAllStatuses = skill.kind === 'heal_all' && effect.cure;
  if (healsAllStatuses || hasLegacyCure || hasMysticCure || rules.arcana_cure || rules.sovereign?.cure || hasSaintCure) {
    for (const status of data.statusEffects?.values() ?? []) {
      if (healsAllStatuses
        || (hasLegacyCure && curedBy(status, skill.name))
        || (hasMysticCure && mysticCureStatus(data, status.id, rules.mystic))
        || (rules.arcana_cure && arcanaCureStatus(status, rules.arcana_cure))
        || (rules.sovereign?.cure && universalCureStatus(status))
        || (hasSaintCure && status.id !== 'petrify' && universalCureStatus(status))) explicitIds.push(status.id);
    }
  }
  return [...new Set(explicitIds)].map(id => data.statusEffects?.get(id)).filter(Boolean);
}

// 石化中は行動できないが、石化を解除できる技能の治療対象にはなれる。
// 回復・補助などの別効果にはこの例外を広げない。
export const skillCuresPetrify = (data, skill) =>
  Boolean(skill && skillCureStatuses(data, skill).some(status => status.id === 'petrify'));

// 現行の治療専用技能に限る。治療に加えて独立した強化・回復を行う技能は
// 治療対象がいなくてもその別効果を使える。
export const currentPureCure = skill => Boolean(skill?.f2Plan &&
  !skill.effect?.rules?.cure_prevention &&
  (['cure', 'cure_all'].includes(skill.kind) || skill.effect?.rules?.sovereign?.cure));

export function cureRecipientBlock(data, skill, member, statuses = {}) {
  if (!(member?.hp > 0)) return '生存している味方を選んでください';
  const ids = skillCureStatuses(data, skill).map(status => status.id);
  if (statuses.petrify && !ids.includes('petrify')) return '石化を治療できない';
  return ids.some(id => statuses[id]) ? '' : '治療できる状態異常がない';
}
