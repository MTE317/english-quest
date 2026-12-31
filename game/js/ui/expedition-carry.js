import { returnItems } from '../dungeon.js?v=inheritance-gates-2-escape-reroll-1';

export function expeditionCarry(data, game, run, readOnly = false) {
  const feather = game.items?.return_feather ?? 0;
  const returnIds = !readOnly && !run.battle && run.state === 'ready' ? returnItems(data, game, run) : [];
  const usable = returnIds.includes('return_feather');
  const featherStatus = readOnly ? '閲覧専用'
    : run.state === 'cleared' ? '羽を使わず帰還できます'
    : !feather ? 'なし'
    : usable ? '使用できます' : 'ここでは使えません';
  return { feather, returnIds, featherStatus };
}
