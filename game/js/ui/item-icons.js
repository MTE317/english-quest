import { CRAFT_MATERIAL_ICONS } from './crafting-material-icons-v1-data.js';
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

// unique-materials.png の並び。特殊素材と、個別絵が未登録の素材の共通絵。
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
// unique-crystals.png の左上から横順。等級変更やマスターの並べ替えに依存しない敵IDで指定する。
const crystalAtlas = new URL('../../art/items/unique-crystals.png', import.meta.url);
const crystalEnemies = [
  // 魔晶（風・炎・氷、毒・昆虫・異形）
  'map1_nycter', 'map4_sky_draen', 'map9_elyua', 'map9_shuraha',
  'map12_phirant', 'map4_flame_flit', 'map6_shurei', 'map11_borm',
  'map7_verk', 'map7_solma', 'map7_helga', 'map7_amarga',
  'map7_borma', 'map11_carne', 'map15_vila', 'map16_moldeck',
  // 魔晶（装甲・機械）と霊核（獣・竜・森）
  'm04_007', 'map10_luxid', 'map10_ferel', 'map14_veg',
  'map14_mercia', 'map14_verna', 'map15_garne', 'map15_rivet',
  'map1_valley_ironboar', 'map3_pearl_klav', 'map4_flame_ignel', 'map4_den_rhodra',
  'map4_den_ohrun', 'map7_milache', 'map9_albar', 'map11_polune',
  // 霊核（氷・雷・機巧、岩石・溶岩）
  'map6_turim', 'map13_felda', 'map13_alvi', 'map4_ridge_throm',
  'map14_orti', 'map5_trans_orx', 'map5_alloy_bruk', 'map15_magnil',
  'map4_obsid_sord', 'map4_melt_volk', 'map4_future_berio', 'map8_garm',
  'map16_ragul', 'map17_norgal', 'map18_dolme', 'map19_margo',
  // 神獣の魔晶
  'map4_cloud_zeon', 'map4_sky_aurion', 'map4_sky_solfer',
  'map17_oren', 'map17_gratia', 'map17_elgaia',
  'map17_arcelis', 'map17_ceres', 'map17_rayel',
  'map17_ilva', 'map17_ragnia', 'map18_olmea',
  // 異形の魔晶
  'map5_lab_noedra', 'map5_null_eyris', 'map5_null_zenrak',
  'map11_nerek', 'map11_milga', 'map11_gilza',
  'map11_rugmea', 'map13_orve', 'map13_nerik',
  'map14_eldora', 'map16_garek', 'map16_egra',
  // 星・深淵の魔晶と異形の霊核
  'map18_lunax', 'map20_egul', 'map20_zelnak',
  'map20_grasel', 'map20_nexa', 'map20_balgoa',
  'map20_orva', 'map20_nemedis', 'map20_nocte',
  'map10_zelna', 'map16_egne', 'map20_molvi',
  // 秘晶（古城・森と大地）
  'map1_old_road_knight', 'map1_castle_lord', 'map2_catacombs_nox',
  'map2_pass_grondel', 'map2_gate_sylvan', 'map8_salvan',
  'map7_tirne', 'map7_velgaza', 'map7_molzea',
  // 秘晶（海と鏡）
  'map3_coral_shelka', 'map9_ecrio', 'map11_luvora',
  'map3_city_neris', 'map3_altar_selene', 'map3_palace_neptos',
  'map10_negrad', 'map10_luciam', 'map10_noxiam',
  // 秘晶（天空・神獣と竜）
  'map2_trail_valstorm', 'map12_volnia', 'map4_ridge_zaig',
  'map4_spring_aster', 'map4_canopy_caeloth', 'map17_arcelion',
  'map4_den_ryuzan', 'map6_gracil', 'map8_terragal',
  'map9_aqueris', 'map15_ignelard', 'map20_elnagis',
  // 秘晶（機巧・時と戦王）
  'map5_foundry_bastion', 'map5_tower_arkon', 'map5_core_lumegis', 'map5_null_azravel',
  'map10_glichet', 'map13_enros', 'map13_procros', 'map13_retrocros',
  'map15_carva', 'map15_zorken', 'map16_balkran', 'map16_dolvan',
  'map19_sein', 'map19_dolk', 'map19_verdi', 'map19_arvel',
];

// 追加の魔晶・霊核も敵IDで固定する。各グループ内は左上から横順。
const extraCrystalAtlas = new URL('../../art/items/unique-crystals-extra.png', import.meta.url);
const extraCrystalEnemies = [
  // 魔晶　開始位置 0
  'nut_squirrel', 'wolf_pup', 'map1_valley_mossstag', 'map1_florula',
  'eq3_stingbee', 'wisp_dragonfly', 'wind_spirit', 'harpy',
  'eq3_lantern_fairy', 'eq3_road_wisp', 'eq3_ember_imp', 'eq3_crystal_fae',
  'goblin', 'skeleton', 'stone_statue', 'eq3_stone_young',
  'slime', 'marsh_frog', 'map3_coral_momu',
  'map3_shore_kail', 'eq3_tide_ghost', 'map3_pearl_lamella',
  // 霊核（★1〜3）　開始位置 22
  'map1_field_great_mantis', 'map1_strong_002', 'map2_strong_005', 'map8_strong_058',
  'map1_highway_fang_goblin', 'map1_strong_004', 'map2_strong_009', 'map2_strong_007',
  'map1_strong_001', 'map1_strong_003', 'map2_strong_011', 'map8_strong_059',
  'map1_hill_crown_florula', 'map2_strong_012', 'map2_strong_016', 'map2_strong_010',
  'map2_strong_017', 'map3_strong_019', 'map9_strong_062',
  'map3_strong_020', 'map3_strong_022', 'map3_strong_021',
  // 霊核（★4〜6）　開始位置 44
  'map2_strong_018', 'map3_strong_024', 'map9_strong_063', 'map3_strong_026',
  'map11_strong_074', 'map3_strong_027', 'map11_strong_075', 'map5_strong_040',
  'map3_strong_025', 'map10_strong_068', 'map4_strong_031',
  'map4_strong_034', 'map4_strong_028', 'map7_strong_053',
  'map7_strong_052', 'map1_strong_015', 'map12_strong_080',
  'map6_strong_046', 'map10_strong_069', 'map8_strong_060',
  'map5_strong_038', 'map5_strong_041', 'map5_strong_039', 'map13_strong_085',
  'map4_strong_035', 'map5_strong_044', 'map5_strong_042', 'map5_strong_043',
  // 霊核（★7〜9）　開始位置 72
  'map6_strong_048', 'map6_strong_049', 'map6_strong_050', 'map7_strong_055',
  'map9_strong_065', 'map9_strong_066', 'map11_strong_076', 'map12_strong_082',
  'map10_strong_071', 'map10_strong_072', 'map13_strong_086', 'map13_strong_087',
  'map14_strong_090', 'map14_strong_091', 'map14_strong_092', 'map14_strong_093',
  'map16_strong_101', 'map16_strong_102', 'map16_strong_103', 'map12_strong_083',
  'map12_strong_081', 'map7_strong_056', 'map11_strong_078', 'map16_strong_104',
  'map15_strong_096', 'map15_strong_097', 'map15_strong_098',
  // 霊核（★10〜12）　開始位置 99
  'map6_strong_051', 'map15_strong_100', 'map9_strong_067', 'map19_strong_118',
  'map19_strong_117', 'map19_strong_119', 'map18_strong_114', 'map18_strong_115',
  'map10_strong_073', 'map12_strong_084', 'map14_strong_095',
  'map7_strong_057', 'map11_strong_079', 'map13_strong_089',
  'map17_strong_107', 'map17_strong_108', 'map18_strong_111',
  'map18_strong_113', 'map17_strong_106', 'map17_strong_109',
  'map20_strong_120', 'map20_strong_122', 'map20_strong_123',
];

// unique-trophies.png の左上から横順。最終行の右端は空き。
const trophyAtlas = new URL('../../art/items/unique-trophies.png', import.meta.url);
const trophyEnemies = [
  // 討伐証（40種）
  'map1_bounty_almiraj', 'map1_bounty_grimgar', 'map6_valro', 'map1_bounty_oberon', 'map7_faremia',
  'map11_gloria', 'map2_bounty_aerok', 'thunderbird', 'map12_askaro', 'map4_bounty_stellar',
  'map14_lufelis', 'map6_guld', 'map2_bounty_naglas', 'map3_bounty_barl', 'map11_grave',
  'map3_bounty_caelum', 'map9_calvi', 'map9_reivo', 'map3_bounty_delgis', 'map3_bounty_morla',
  'map8_forno', 'map2_bounty_morvan', 'map18_rigva', 'map18_vernas', 'map2_bounty_gald',
  'map4_bounty_obsidurn', 'map12_baldona', 'map7_ragam', 'map4_bounty_ashkarn', 'map4_bounty_kaized',
  'map16_gargano', 'map5_bounty_asmod', 'map5_bounty_gearwulf', 'map5_bounty_voldrant', 'map13_chronom',
  'map13_orvas', 'wandering_armor', 'map5_bounty_nullox', 'map10_vilmi', 'map14_maldia',
  // 証片（19種）
  'map1_well_keeper', 'map2_gate_bulk', 'map3_city_zalk', 'map3_palace_triton', 'map4_canopy_orion',
  'map5_seal_gramus', 'map1_castle_mordred', 'map2_catacombs_verm', 'map5_null_orthez', 'map4_den_baruk',
  'map9_aldo', 'map11_meltina', 'map12_barava', 'map16_regna', 'map5_core_vertig',
  'map14_garone', 'map8_cavalry', 'map10_fiora', 'map19_balzark',
];

const uniqueIcons = new Map();
for (const {id, name, enemyId} of MAGIC_STONE_UNIQUE_MATERIALS) {
  const motif = name.slice(name.lastIndexOf('の') + 1);
  const crystal = ['魔晶', '霊核', '秘晶'].includes(motif) ? crystalEnemies.indexOf(enemyId) : -1;
  if (crystal >= 0) {
    uniqueIcons.set(id, [crystalAtlas, crystal, 13, 10]);
    continue;
  }
  const extra = ['魔晶', '霊核'].includes(motif) ? extraCrystalEnemies.indexOf(enemyId) : -1;
  if (extra >= 0) {
    uniqueIcons.set(id, [extraCrystalAtlas, extra, 13, 10]);
    continue;
  }
  const trophy = ['討伐証', '証片'].includes(motif) ? trophyEnemies.indexOf(enemyId) : -1;
  if (trophy >= 0) {
    uniqueIcons.set(id, [trophyAtlas, trophy, 10, 6]);
    continue;
  }
  const index = uniqueSprites.indexOf(motif);
  if (index >= 0) uniqueIcons.set(id, [uniqueAtlas, index, 7, 7]);
}

const craftIcons=new Map(CRAFT_MATERIAL_ICONS.map(([id,cell,hue,saturation])=>[id,{cell,hue,saturation}]));
function spriteSheet(key) {
  if(craftIcons.has(key))return [uniqueAtlas,craftIcons.get(key).cell,7,7];
  if (uniqueIcons.has(key)) return uniqueIcons.get(key);
  if (coreSprites.includes(key)) return [coreAtlas, coreSprites.indexOf(key), 3, 1];
  const material = MATERIAL_SPRITES.indexOf(key);
  if (material >= 0) return [materialAtlas, material, MATERIAL_ATLAS_COLUMNS, MATERIAL_ATLAS_ROWS];
  return [atlas, ITEM_SPRITES.indexOf(key), 8, 6];
}

export function spriteIcon(key, className = 'equipment-icon') {
  const [sheet, index, columns, rows] = spriteSheet(key);
  if (index < 0) return null;
  const craft=craftIcons.get(key);
  return el('span', {
    class: className + ' item-pixel-icon',
    'data-item-icon': key,
    'aria-hidden': 'true',
    style: 'display:inline-block;width:32px;height:32px;min-width:32px;flex:0 0 32px;vertical-align:middle;image-rendering:pixelated;background-image:url("' + sheet.href + '");background-repeat:no-repeat;background-size:' + (columns*32) + 'px ' + (rows*32) + 'px;background-position:' +
      (-32 * (index % columns)) + 'px ' + (-32 * Math.floor(index / columns)) + 'px;'+(craft?'filter:hue-rotate('+craft.hue+'deg) saturate('+craft.saturation+'%);':''),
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
  if(craftIcons.has(id))return id;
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
