export function essenceExchangeLimit(data, game, sourceId) {
  const owned = game.storage.materials[sourceId];
  const cost = data.essences?.exchangeCost;
  if (!Number.isSafeInteger(cost) || cost < 2 || !Number.isSafeInteger(owned) || owned < 1) return 0;
  return Math.floor(owned / cost);
}

export function exchangeEssences(data, game, { sourceId, targetId, count }) {
  const source = data.essenceDefs?.get(sourceId);
  const target = data.essenceDefs?.get(targetId);
  if (!source || !target || sourceId === targetId || source.essenceStage !== target.essenceStage) {
    throw new Error('同じ段階の別のエッセンスを選んでください。');
  }
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('交換個数が不正です。');
  if (count > essenceExchangeLimit(data, game, sourceId)) throw new Error('交換元のエッセンスが足りません。');

  const stock = game.storage.materials;
  const targetOwned = stock[targetId] ?? 0;
  if (!Number.isSafeInteger(targetOwned) || targetOwned < 0 || !Number.isSafeInteger(targetOwned + count)) {
    throw new Error('交換先の所持数を更新できません。');
  }
  const spent = count * data.essences.exchangeCost;
  stock[sourceId] -= spent;
  if (stock[sourceId] === 0) delete stock[sourceId];
  stock[targetId] = targetOwned + count;
  return `${source.name}×${spent}を${target.name}×${count}に交換した。`;
}
