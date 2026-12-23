import { manaMaterialId } from './drop-refresh-materials.js?v=gear12-1';
import { materialPriority, tierPayment } from './material-payment.js?v=auto-1';

export const MANA_RATIO = 5;

export function manaPlan(stock, star, count) {
  const id = manaMaterialId(star);
  return { id, star, count, owned: stock[id] ?? 0,
    ...tierPayment(stock, manaMaterialId, star, count, MANA_RATIO, materialPriority('manaPriority')) };
}

export function enhancementMana(data, game, star, target) {
  const count = data.balance.equipment_economy.manaMilestones[target];
  return count === undefined ? null : manaPlan(game.storage.materials, star, count);
}
