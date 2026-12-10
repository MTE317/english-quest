import {essenceRefreshActive} from './essence-grades.js?v=essence-refresh-1';
export const essenceExchangeCost=data=>essenceRefreshActive(data)?3:data.essences?.exchangeCost;
export function canExchangeEssence(data,source,target){
  if(!source||!target||source.id===target.id)return false;
  if(!essenceRefreshActive(data))return source.essenceStage===target.essenceStage;
  if(source.essenceGradeVersion!==target.essenceGradeVersion)return false;
  return source.essenceStage===target.essenceStage ||
    (source.essenceGradeVersion===2 && source.essenceFamily===target.essenceFamily && target.essenceStage===source.essenceStage+1);
}
export function essenceExchangeLimit(data, game, sourceId) {
  const owned = game.storage.materials[sourceId];
  const cost = essenceExchangeCost(data);
  if (!Number.isSafeInteger(cost) || cost < 2 || !Number.isSafeInteger(owned) || owned < 1) return 0;
  return Math.floor(owned / cost);
}

export function exchangeEssences(data, game, { sourceId, targetId, count }) {
  const source = data.essenceDefs?.get(sourceId);
  const target = data.essenceDefs?.get(targetId);
  if (!canExchangeEssence(data,source,target)) {
    throw new Error('同じ段階の別のエッセンス、または同系統の1段上を選んでください。');
  }
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('交換個数が不正です。');
  if (count > essenceExchangeLimit(data, game, sourceId)) throw new Error('交換元のエッセンスが足りません。');

  const stock = game.storage.materials;
  const targetOwned = stock[targetId] ?? 0;
  if (!Number.isSafeInteger(targetOwned) || targetOwned < 0 || !Number.isSafeInteger(targetOwned + count)) {
    throw new Error('交換先の所持数を更新できません。');
  }
  const spent = count * essenceExchangeCost(data);
  stock[sourceId] -= spent;
  if (stock[sourceId] === 0) delete stock[sourceId];
  stock[targetId] = targetOwned + count;
  return `${source.name}×${spent}を${target.name}×${count}に交換した。`;
}
