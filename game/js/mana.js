import { manaMaterialId } from './drop-refresh-materials.js?v=mana-drop-rate-1';

export const MANA_RATIO = 5;

// 強化石の下位代用とは別。魔素は同じ★の在庫だけを見積もる。
export function enhancementMana(data, game, star, target) {
  const count = data.balance.equipment_economy.manaMilestones[target];
  if (count === undefined) return null;
  const id = manaMaterialId(star);
  const owned = game.storage.materials[id] ?? 0;
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(owned) || owned < 0)
    throw Error('強化に必要な魔素の数量が不正です。');
  return { id, star, count, owned, missing: Math.max(0, count - owned) };
}

// 未公開の★へ変換して使い道がなくなるのを防ぐ。
export function manaExchangeStars(data) {
  if (!data.balance?.loot_refresh?.active) return [];
  const ranks = new Set((data.worldRoutes?.nodes ?? []).filter(node => !node.pending).map(node => node.rank));
  const available = star => ranks.has(star) && data.materials.get(manaMaterialId(star))?.kind === 'mana';
  return [...ranks].filter(star => Number.isInteger(star) && star > 0 && available(star) && available(star + 1))
    .sort((a, b) => a - b);
}

export function exchangeMana(data, game, star, quantity) {
  if (!manaExchangeStars(data).includes(star)) throw Error('交換できない魔素です。');
  const cost = quantity * MANA_RATIO;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(cost))
    throw Error('交換する個数が不正です。');
  const stock = game.storage.materials;
  const from = manaMaterialId(star), to = manaMaterialId(star + 1);
  const owned = stock[from] ?? 0, held = stock[to] ?? 0;
  if (!Number.isSafeInteger(owned) || owned < cost) throw Error('交換する魔素が足りません。');
  if (!Number.isSafeInteger(held) || held < 0 || !Number.isSafeInteger(held + quantity))
    throw Error('交換後の魔素の所持数が不正です。');
  if (owned === cost) delete stock[from];
  else stock[from] = owned - cost;
  stock[to] = held + quantity;
  return `★${star}の魔素${cost}個を★${star + 1}の魔素${quantity}個に交換した。`;
}
