import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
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
// 85 approved detailed sprites and four retained category/enhancement sprites.
// Row-major order; see art/items/material-icons-manifest.json for source pixel hashes.
export const MATERIAL_ATLAS_COLUMNS = 10;
export const MATERIAL_SPRITES = Object.freeze([
  'equipment-magic-stone',
  'imprint-stone',
  'adventure-jewel',
  'star-luck-crystal',
  'enhancement-stone',
  'equipment_stone_sword',
  'equipment_stone_greatsword',
  'equipment_stone_katana',
  'equipment_stone_dagger',
  'equipment_stone_axe',
  'equipment_stone_spear',
  'equipment_stone_bow',
  'equipment_stone_hammer',
  'equipment_stone_fist',
  'equipment_stone_staff',
  'equipment_stone_tome',
  'equipment_stone_instrument',
  'equipment_stone_gun',
  'equipment_stone_whip',
  'equipment_stone_scythe',
  'equipment_stone_fan',
  'equipment_stone_light',
  'equipment_stone_medium',
  'equipment_stone_heavy',
  'equipment_stone_small_shield',
  'equipment_stone_shield',
  'equipment_stone_great_shield',
  'equipment_stone_cloak',
  'equipment_stone_ring',
  'equipment_stone_bracelet',
  'equipment_stone_necklace',
  'equipment_stone_charm',
  'imprint_stone_warrior',
  'imprint_stone_spell',
  'imprint_stone_curse',
  'imprint_stone_guard',
  'imprint_stone_bless',
  'imprint_stone_element_slash',
  'imprint_stone_element_pierce',
  'imprint_stone_element_blunt',
  'imprint_stone_element_fire',
  'imprint_stone_element_ice',
  'imprint_stone_element_wind',
  'imprint_stone_element_earth',
  'imprint_stone_element_thunder',
  'imprint_stone_element_water',
  'imprint_stone_element_light',
  'imprint_stone_element_dark',
  'imprint_stone_race_amorphous',
  'imprint_stone_race_beast',
  'imprint_stone_race_humanoid',
  'imprint_stone_race_bird',
  'imprint_stone_race_insect',
  'imprint_stone_race_spirit',
  'imprint_stone_race_plant',
  'imprint_stone_race_undead',
  'imprint_stone_race_golem',
  'imprint_stone_race_ghost',
  'imprint_stone_race_giant',
  'imprint_stone_race_aquatic',
  'imprint_stone_race_demon',
  'imprint_stone_race_machine',
  'imprint_stone_race_fairy',
  'imprint_stone_race_dragon',
  'imprint_stone_race_aberration',
  'imprint_stone_race_divine_beast',
  'adventure_jewel_off_physical',
  'adventure_jewel_off_magic',
  'adventure_jewel_off_weakness',
  'adventure_jewel_ward_slash',
  'adventure_jewel_ward_pierce',
  'adventure_jewel_ward_blunt',
  'adventure_jewel_ward_fire',
  'adventure_jewel_ward_ice',
  'adventure_jewel_ward_wind',
  'adventure_jewel_ward_earth',
  'adventure_jewel_ward_thunder',
  'adventure_jewel_ward_water',
  'adventure_jewel_ward_light',
  'adventure_jewel_ward_dark',
  'adventure_jewel_ward_none',
  'adventure_jewel_status_dot',
  'adventure_jewel_status_lock',
  'adventure_jewel_status_limit',
  'adventure_jewel_status_weak',
  'adventure_jewel_bounty',
  'star_luck_low',
  'star_luck_mid',
  'star_luck_high',
]);
export const MATERIAL_ATLAS_ROWS = Math.ceil(MATERIAL_SPRITES.length / MATERIAL_ATLAS_COLUMNS);
const materialAtlas = new URL('../../art/items/material-icons.png?v=material-detail-1', import.meta.url);
const coreAtlas = new URL('../../art/items/magic-cores.png', import.meta.url);
const coreSprites = ['ms_core_low', 'ms_core_mid', 'ms_core_high'];

// unique-materials.png の並び。敵の二つ名を除き、最後の「の」以降で絵を共有する。
const uniqueAtlas = new URL('../../art/items/unique-materials.png', import.meta.url);
const uniqueSprites = [
  '討伐証', '証片', '秘晶', '魔晶', '霊核', '黙晶', '吹雪霊晶',
  '禁書晶', '終灯晶', '魔蝕核', '毒菌核', '貫穿核', '融合水核', '中枢核',
  '裏界核', '源樹核', '黒冠核', '虚星核', '毒牙', '原初牙', '異星顎',
  '焦蝕角', '滅界角', '聖角', '永霜角', '聖羽', '氷冠羽', '天風逆鱗',
  '雷竜逆鱗', '光竜逆鱗', '闇竜逆鱗', '炉心殻', '虚星殻', '暗黒膜', '束筋',
  '古巨骨', '焔章', '氷章', '雷章', '氷刻紋', '不滅紋', '封印片',
  '武王槌', '武王刃', '戦将刃', '墓刃片', '骸盾片', '猛菌冠', '光冠',
];
const uniqueIcons = new Map();
for (const {id, name, tier, minStar} of MAGIC_STONE_UNIQUE_MATERIALS) {
  const motif = name.slice(name.lastIndexOf('の') + 1);
  const index = uniqueSprites.indexOf(motif);
  if (index < 0) continue;
  // 代替レシピで上級結晶が重なるため、入手先の最低★が11以上なら光条を追加する。
  const shine = tier === 'high' && minStar >= 11 && (motif === '秘晶' || motif === '魔晶');
  uniqueIcons.set(id, {index, tier, shine});
}

function spriteSheet(key) {
  if (uniqueIcons.has(key)) return [uniqueAtlas, uniqueSprites, 7, 7];
  if (coreSprites.includes(key)) return [coreAtlas, coreSprites, 3, 1];
  if (MATERIAL_SPRITES.includes(key)) return [materialAtlas, MATERIAL_SPRITES, MATERIAL_ATLAS_COLUMNS, MATERIAL_ATLAS_ROWS];
  return [atlas, ITEM_SPRITES, 8, 6];
}

export function spriteIcon(key, className = 'equipment-icon') {
  const unique = uniqueIcons.get(key);
  const [sheet, keys, columns, rows] = spriteSheet(key);
  const index = unique?.index ?? keys.indexOf(key);
  if (index < 0) return null;
  return el('span', {
    class: className + ' item-pixel-icon',
    'data-item-icon': key,
    'data-material-tier': unique?.tier,
    'data-material-shine': unique?.shine,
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
  if (coreSprites.includes(id) || MATERIAL_SPRITES.includes(id)) return id;
  const imprint = id.replace(/_(low|mid|high)$/, '');
  if (id.startsWith('imprint_stone_') && MATERIAL_SPRITES.includes(imprint)) return imprint;
  if (id.startsWith('ms_core_') || id.startsWith('ms_catalyst_')) return 'equipment-magic-stone';
  if (id.startsWith('ms_imprint_')) {
    // Reuse approved element/race artwork where a matching effect exists.
    const family=id.slice('ms_imprint_'.length);
    const candidate='imprint_stone_'+family.replace(/^elem_/,'element_').replace(/^phys_/,'element_');
    return MATERIAL_SPRITES.includes(candidate)?candidate:'imprint-stone';
  }
  if (id.startsWith('ms_unique_')) return uniqueIcons.has(id) ? id : 'material';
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
