import { el } from '../dom.js?v=skill-growth-2';
import { intrinsicEffectDisplays } from '../equipment-effects.js?v=enchantment-effect-rows-1';
import { affixDisplayRating } from '../affix-display-rating.js?v=workshop-base-stats-1';
import { gearRarityLabel } from '../equipment-scaling.js?v=craft-affix-slots-1';

export function equipmentEffectLine({ label, amount, note }, { fixed = false, prefix = '', hideLabel = false, original, rating } = {}) {
  const detail = [note, original == null ? '' : `元の数値 ${original}`].filter(Boolean).join(' ／ ');
  return el(fixed ? 'strong' : 'span', { class: 'equipment-effect-line' },
    el('span', { class: 'equipment-effect-label' }, prefix, hideLabel && amount ? null : label, amount ? ' ' : null),
    amount ? el('span', { class: 'equipment-effect-amount', 'data-rarity': rating?.id, title: rating?.label },
      amount, rating ? el('span', { class: 'equipment-effect-rating' }, `（${rating.label}）`) : null) : null,
    detail ? el('small', { class: 'equipment-effect-note' }, `（${detail}）`) : null);
}

export function intrinsicEffectLines(data, def) {
  return intrinsicEffectDisplays(data, def).map(effect => equipmentEffectLine(effect, { fixed: true }));
}

export function equipmentAffixRating(data, def, gear, key) {
  const id = affixDisplayRating(data, def, gear, key);
  return id ? { id, label: gearRarityLabel(data, id) } : undefined;
}
