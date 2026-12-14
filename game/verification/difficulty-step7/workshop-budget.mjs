// Verification policy only. A live workshop charge must be affordable before the
// simulated player commits to a roll; otherwise preserve resources and RNG.
import { enchantCost } from '../../js/enchantment-roll.js';
import { ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js';

export function affordableWorkshopRoll(data, game, definition, mode) {
  return Boolean(definition) &&
    game.gold >= enchantCost(data, definition, mode) &&
    (game.storage.materials[ENCHANT_POWDER_ID] ?? 0) >= enchantPowderCost(data, mode);
}
