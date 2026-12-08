import { el } from '../dom.js?v=skill-growth-2';
import { intrinsicEffectDisplays } from '../equipment-effects.js?v=enchantment-effect-rows-1';

export function equipmentEffectLine({ label, amount, note }, { fixed = false, prefix = '', hideLabel = false, original } = {}) {
  const detail = [note, original == null ? '' : `元の数値 ${original}`].filter(Boolean).join(' ／ ');
  return el(fixed ? 'strong' : 'span', { class: 'equipment-effect-line' },
    el('span', { class: 'equipment-effect-label' }, prefix, hideLabel && amount ? null : label, amount ? ' ' : null),
    amount ? el('span', { class: 'equipment-effect-amount' }, amount) : null,
    detail ? el('small', { class: 'equipment-effect-note' }, `（${detail}）`) : null);
}

export function intrinsicEffectLines(data, def) {
  return intrinsicEffectDisplays(data, def).map(effect => equipmentEffectLine(effect, { fixed: true }));
}
