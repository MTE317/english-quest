import { returnItems } from '../dungeon.js?v=alchemy-consolidated-1';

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
