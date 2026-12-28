import { el } from '../dom.js?v=step9-debug-cleanup-1';

// 45 individual 32×32px cells in a single transparent 256×192 PNG.
// Row-major order. Keep this list in sync with art/items/item-icons.png.
export const ITEM_SPRITES = Object.freeze([
  'sword','greatsword','katana','katana-2h','dagger','axe','axe-2h','spear',
  'spear-2h','bow','hammer','hammer-2h','fist','staff','staff-2h','tome',
  'instrument','instrument-2h','gun','whip','scythe','fan','small_shield','shield',
  'great_shield','heavy-head','medium-head','light-head','heavy-body','medium-body','light-body','heavy-arm',
  'medium-arm','light-arm','cloak','accessory','hp','mp','cure','other',
  'material','essence','stone','powder','revive',
]);
const atlas = new URL('../../art/items/item-icons.png?v=item-pixel-2', import.meta.url);
// Approved design A: five shared 32×32 material sprites in a separate 160×32 atlas.
// All material subtypes and grades share their category's illustration.
export const MATERIAL_SPRITES = Object.freeze([
  'equipment-magic-stone','imprint-stone','adventure-jewel','star-luck-crystal','enhancement-stone',
]);
const materialAtlas = new URL('../../art/items/material-icons.png?v=material-a-approved-1', import.meta.url);
export function spriteIcon(key, className = 'equipment-icon') {
  const materialIndex = MATERIAL_SPRITES.indexOf(key);
  const isMaterial = materialIndex >= 0;
  const index = isMaterial ? materialIndex : ITEM_SPRITES.indexOf(key);
  if (index < 0) return null;
  const sheet = isMaterial ? materialAtlas : atlas;
  const columns = isMaterial ? MATERIAL_SPRITES.length : 8;
  const rows = isMaterial ? 1 : 6;
  return el('span', {
    class: className + ' item-pixel-icon',
    'data-item-icon': key,
    'aria-hidden': 'true',
    style: 'display:inline-block;width:32px;height:32px;min-width:32px;flex:0 0 32px;vertical-align:middle;image-rendering:pixelated;background-image:url("' + sheet.href + '");background-repeat:no-repeat;background-size:' + (columns*32) + 'px ' + (rows*32) + 'px;background-position:' +
      (-32 * (index % columns)) + 'px ' + (-32 * Math.floor(index / columns)) + 'px;',
  });
}
export function itemIconKey(item) {
  const effect = String(typeof item === 'string' ? item : item?.effect ?? '');
  if(effect==='alchemy_attack')return 'essence';
  if(effect==='alchemy_buff'||effect==='alchemy_debuff')return 'cure';
  if (effect.startsWith('heal_hp')) return 'hp';
  if (effect.startsWith('heal_mp')) return 'mp';
  if (effect.startsWith('revive')) return 'revive';
  if (effect.startsWith('cure') || effect.startsWith('buff_') || effect === 'receive_heal') return 'cure';
  return 'other';
}
export const itemIcon = item => spriteIcon(itemIconKey(item));
export function materialIconKey(material, fallbackId = '') {
  const id = typeof material === 'string' ? material : material?.id ?? fallbackId;
  if (id === 'enchant_powder') return 'powder';
  if (id.startsWith('equipment_stone_')) return 'equipment-magic-stone';
  if (id.startsWith('imprint_stone_')) return 'imprint-stone';
  if (id.startsWith('adventure_jewel_')) return 'adventure-jewel';
  if (/^star_luck_(low|mid|high)$/.test(id)) return 'star-luck-crystal';
  if (/^enhancement_stone_star_(?:[1-9]|1[0-2])$/.test(id)) return 'enhancement-stone';
  if (id.startsWith('star_luck_') || id.startsWith('rarity_crystal_') || id === 'rarity_promotion_crystal' || id === 'rarity_transfer_crystal') return 'stone';
  if (id.startsWith('enhancement_stone_')) return 'stone';
  if (material?.kind === 'essence' || id.startsWith('essence_')) return 'essence';
  return 'material';
}
export const materialIcon = (material, id) => spriteIcon(materialIconKey(material, id));
