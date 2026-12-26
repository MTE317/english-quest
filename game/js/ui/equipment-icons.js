import { weaponIcon, weaponIconKey } from './weapon-icons.js?v=step9-debug-cleanup-1';
import { spriteIcon } from './item-icons.js?v=step9-debug-cleanup-1';
import { weaponHandsForGeneration } from '../equipment-rulebook.js?v=equipment-generation-1';

const shieldKinds = new Set(['small_shield','shield','great_shield']);
const armorWeights = new Set(['heavy','medium','light']);
const armorSlots = new Set(['head','body','arm']);
export function armorIconKey(slot, kind, weight) {
  if (slot === 'shield') return shieldKinds.has(kind) ? kind : 'shield';
  if (slot === 'accessory' || slot === 'accessory1' || slot === 'accessory2') return 'accessory';
  if (slot === 'cloak') return 'cloak';
  if (armorSlots.has(slot)) return (armorWeights.has(weight) ? weight : 'heavy') + '-' + slot;
  return null;
}
export function armorIcon(slot, kind, weight) {
  return spriteIcon(armorIconKey(slot, kind, weight), 'equipment-icon armor-icon');
}
function iconHands(def, data) {
  if (data?.weaponTypes) return weaponHandsForGeneration(data, def) ?? def.individualHands ?? def.hands;
  return def.individualHands ?? def.hands;
}
export function equipmentIconKey(def, data) {
  if (!def) return null;
  return def.slot === 'weapon' ? weaponIconKey(def.kind, iconHands(def, data))
    : armorIconKey(def.slot, def.kind, def.armorWeight);
}
export function equipmentIcon(def, data) {
  if (!def) return null;
  return def.slot === 'weapon' ? weaponIcon(def.kind, iconHands(def, data)) : armorIcon(def.slot, def.kind, def.armorWeight);
}
