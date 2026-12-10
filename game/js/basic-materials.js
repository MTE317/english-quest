export function basicMaterialLabel(data, star) {
  return data.balance?.loot_refresh?.active === true ? `魔素 ★${star}` : `★${star}の基本素材`;
}

export function basicMaterialStock(data, game, star) {
  const stacks = Object.entries(game.storage?.materials ?? {}).filter(([id, count]) => {
    const material = data.materials.get(id);
    const eligible = data.balance?.loot_refresh?.active === true ? material?.kind === 'mana'
      : material?.kind === 'common' && material.sourceMonster;
    return eligible && material.rank === star && Number.isSafeInteger(count) && count > 0;
  }).sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, 'en'));
  return { owned: stacks.reduce((sum, [, count]) => sum + count, 0), stacks };
}

/** 種類不問の素材は、製作と同じく在庫の多い種類から使う。 */
export function basicMaterialPayment(stock, count) {
  const materials = {};
  for (const [id, owned] of stock.stacks) {
    if (!count) break;
    const take = Math.min(owned, count);
    materials[id] = take;
    count -= take;
  }
  if (count) throw new Error('基本素材が足りません。');
  return materials;
}
