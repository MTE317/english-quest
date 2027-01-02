import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { fixedDisplayName, fixedHandsLabel, fixedGearDetails, fixedGearHeading, fixedGearIcon } from './fixed-gear-card.js?v=equipment-names-magic-1';

// Construct the detailed comparison only when the player opens a particular item.
export function gearTile(data, gear, { count=1, catalog=false, current=false, inspect } = {}) {
  const name = fixedDisplayName(gear.name);
  const hands = fixedHandsLabel(gear);
  const flags = [gear.locked && '保護中', gear.available === false && '装備不可'].filter(Boolean);
  const label = [name, hands, '★' + gear.star, !catalog && !gear.bossUnique && !gear.noQuality && '品質 +' + gear.quality,
    count > 1 && count + '個', ...flags].filter(Boolean).join('、');
  const tile = el('button', {
    type:'button', class:current ? 'fg-current' : 'fg-tile',
    'aria-haspopup':'dialog', 'aria-label':(current ? '装備中、' : '') + label + 'の詳細',
    onclick:() => {
      const options = inspect?.() ?? {};
      openDetails(data, gear, tile, { ...options, count, catalog, label });
    },
  }, current ? fixedGearHeading(gear) : [
    el('span', {class:'fg-rank'}, el('span', {class:'fg-star'}, '★'+gear.star),
      !catalog && !gear.bossUnique && !gear.noQuality && el('span', {class:'fg-grade'}, ' +' + gear.quality)),
    el('span', {class:'fg-sprite'}, fixedGearIcon(gear),
      count > 1 && el('span', {class:'fg-stack'}, '×'+count)),
    el('span', {class:'fg-name'}, name),
    hands && el('span', {class:'fg-hands'}, hands),
    flags.map(flag=>el('span', {class:flag==='保護中'?'fg-protected':'fg-down'}, flag)),
  ]);
  return tile;
}

function openDetails(data, gear, tile, { label, count, catalog, versions, extra, action }) {
  const dialog = el('dialog', {class:'fg-dialog', 'aria-label':label, closedby:'any'});
  const dismiss = () => dialog.close();
  const submit = () => {
    if (!dialog.open || action.disabled || (action.confirm && !action.confirm())) return;
    dismiss();
    action.run();
  };
  dialog.append(
    el('div', {class:'fg-dialog-head'}, fixedGearHeading(gear, {count, catalog})),
    el('div', {class:'fg-dialog-body', tabindex:'0'},
      fixedGearDetails(data, gear, {heading:false, versions}), extra),
    el('div', {class:'fg-actions'},
      el('button', {type:'button', onclick:dismiss, autofocus:true}, '閉じる'),
      action && el('button', {type:'button', class:action.destructive?'fg-destructive':'primary',
        disabled:action.disabled, onclick:submit}, action.label)));
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (tile.isConnected && !document.querySelector('dialog[open]')) tile.focus({preventScroll:true});
  });
  document.body.append(dialog);
  dialog.showModal();
}
