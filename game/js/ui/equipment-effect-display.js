import { displayEffectText } from '../ui-number-format.js';
import { definitionWeight, usesEquipmentWeight } from '../equipment-weight.js?v=gear12-1';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { intrinsicEffectDisplays } from '../equipment-effects.js?v=rarity-release-1';
import { affixDisplayRating } from '../affix-display-rating.js?v=ultimate-rarity-2';
import { gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { aptitudeGrade, aptitudeMul, gearFixedEffects } from '../character.js?v=collection-xp-d-1';

export function equipmentEffectLine({ label, amount, note }, { fixed = false, prefix = '', hideLabel = false, original, rating } = {}) {
  const visibleAmount = amount && displayEffectText(/命中|会心率/.test(label) ? String(amount).replace(/(?:pt|ポイント)$/, '%') : amount);
  const detail = [note, original == null ? '' : `元の数値 ${original}`].filter(Boolean).join(' ／ ');
  return el(fixed ? 'strong' : 'span', { class: 'equipment-effect-line' },
    el('span', { class: 'equipment-effect-label' }, prefix, hideLabel && amount ? null : label, amount ? ' ' : null),
    amount ? el('span', { class: 'equipment-effect-amount', 'data-rarity': rating?.id, title: rating?.label },
      visibleAmount, rating ? el('span', { class: 'equipment-effect-rating' }, `（${rating.label}）`) : null) : null,
    detail ? el('small', { class: 'equipment-effect-note' }, `（${displayEffectText(detail)}）`) : null);
}

export function intrinsicEffectLines(data, def, gear = null, member = null) {
  const display = gear && def ? { ...def, intrinsicEffects: gearFixedEffects(data, gear, def, member) } : def;
  return intrinsicEffectDisplays(data, display).map(effect => equipmentEffectLine(effect, { fixed: true }));
}

export function equipmentAffixRating(data, def, gear, key) {
  const id = affixDisplayRating(data, def, gear, key);
  return id ? { id, label: gearRarityLabel(data, id) } : undefined;
}

/** 職の適性で判定。盾・二刀流の装備組合せは実際の仲間の比較で別に表示する。 */
export function equipmentJobGrades(data, def) {
  const groups = new Map();
  for (const job of data.jobsById.values()) {
    if (aptitudeMul(data,job.id,def) == null) continue;
    const grade = aptitudeGrade(data,job.id,def);
    if (!groups.has(grade)) groups.set(grade,[]);
    groups.get(grade).push(job.name);
  }
  const multiplier = grade => data.aptitude.get(grade) ?? (grade === 'D' ? .55 : 1);
  return [...groups].sort(([a],[b]) => multiplier(b)-multiplier(a));
}

export function equipmentJobList(data, def, subject) {
  if (usesEquipmentWeight(subject) || (!subject && data.balance?.equipment_weight?.enabled === true))
    return el('p',{class:'small shop-member'},`装備重量：${definitionWeight(data,def)}${def.slot==='shield'?'（片手武器と併用可）':''}`);
  const groups = equipmentJobGrades(data,def);
  const all = groups.length === 1 && groups[0][0] == null;
  return el('details', { class:'shop-member' },
    el('summary', {}, '装備可能なジョブ'),
    all ? el('p', {class:'small muted'}, 'すべてのジョブで装備できます。')
      : groups.length ? el('ul', {class:'small'}, groups.map(([grade,names])=>el('li', {},
        grade ? el('strong', {}, `適性 ${grade}：`) : null, names.join('・'))))
      : el('p', {class:'small muted'}, '装備できるジョブがありません。'),
    def.slot === 'shield' ? el('p', {class:'small muted'}, '盾は片手武器とのみ併用できます。') : null,
    def.slot === 'weapon' ? el('p', {class:'small muted'}, 'サブ武器として使えるかは主武器とジョブによって異なります。') : null);
}
