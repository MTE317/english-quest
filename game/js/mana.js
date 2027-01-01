import { materialAActive } from './material-economy-a.js?v=magic-stone-economy-2';
import { manaMaterialId } from './drop-refresh-materials.js?v=loot-search-1';
import { materialPriority, tierPayment } from './material-payment.js?v=step9-debug-cleanup-1';

export const MANA_RATIO = 5;

export function manaPlan(stock, star, count) {
  const id = manaMaterialId(star);
  return { id, star, count, owned: stock[id] ?? 0,
    ...tierPayment(stock, manaMaterialId, star, count, MANA_RATIO, materialPriority('manaPriority')) };
}

export function enhancementMana(data, game, star, target) {
  if(materialAActive(data))return null;
  const count = data.balance.equipment_economy.manaMilestones[target];
  return count === undefined ? null : manaPlan(game.storage.materials, star, count);
}
