import { el } from '../dom.js?v=skill-growth-2';
import { returnItems } from '../dungeon.js?v=enemy-multi-action-1';

export function expeditionCarry(data, game, run, readOnly = false) {
  const feather = game.items?.return_feather ?? 0;
  const returnIds = !readOnly && !run.battle && (run.state === 'ready' || run.worldVersion && run.state === 'cleared') ? returnItems(data, game, run) : [];
  const usable = returnIds.includes('return_feather');
  const featherStatus = readOnly ? '閲覧専用'
    : !feather ? 'なし'
    : usable ? '使用できます'
    : ['cleared', 'return_point'].includes(run.state) ? '羽を使わず帰還できます' : 'ここでは使えません';
  return { feather, returnIds, featherStatus };
}

export function createExpeditionCarry(data, game, run, { readOnly, onReturn } = {}) {
  const { feather, featherStatus, returnIds } = expeditionCarry(data, game, run, readOnly);
  return el('section', { class:'panel expedition-carry', 'aria-label':'帰還の羽' },
    el('div', { class:'carry-return' },
      el('span', { class:'small' }, `帰還の羽 ${feather}個（${featherStatus}）`),
      returnIds.map(id => el('button', {type:'button', onclick:() => onReturn?.(id)}, `${data.items.get(id).name}で帰る`))));
}
