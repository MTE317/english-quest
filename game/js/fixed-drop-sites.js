import { WEAPON_GROUPS } from './fixed-equipment-groups.js';

export const DROP_GROUP_LABELS = Object.freeze({
  ...Object.fromEntries(Object.entries(WEAPON_GROUPS).map(([id, [label]]) => [id, label])),
  armor: '防具', shield: '盾', cloak: 'マント', accessory: 'アクセサリー', weapon: '武器全般',
});

// 抽選世代4。出発時の地点IDに固定。空配列は共通配分、weapon は5系統すべて。
const sites = {
  // ★1
  'map1_grassland': [], // 01 川沿いの草原
  'map1_well': ['assault', 'armor'], // 02 街道の井戸
  'map1_woods': ['blade', 'cloak'], // 03 木漏れ日の小道
  'map1_old_road': ['weapon'], // 04 森境の旧道
  'map1_hill': ['focus', 'accessory'], // 06 花咲く丘
  'map1_highway': ['armor', 'shield'], // 08 古い街道
  'map1_field': ['reach', 'ranged'], // 13 羽音の野原
  // ★2
  'map2_old_catacombs': ['shield', 'accessory'], // 05 古い地下墓地
  'map2_stoneguard_pass': ['armor', 'shield'], // 07 石守りの峠
  'map2_white_quarry': ['assault', 'armor'], // 09 白石の採石場
  'map2_sluice_ruins': ['blade', 'cloak'], // 10 水門の遺跡
  'map2_misty_marsh': ['reach', 'focus'], // 16 霧深い湿原
  'map2_blue_crystal_cave': ['ranged', 'accessory'], // 17 青晶の洞窟
  'map8_salt_plain': ['weapon'], // 58 白塩の平原
  // ★3
  'map2_windward_trail': ['ranged', 'cloak'], // 11 風鳴りの山道
  'map2_forest_king_gate': ['shield'], // 12 森王の門
  'map1_valley': ['reach', 'ranged'], // 14 獣群の谷
  'map3_wave_shore': ['blade', 'assault'], // 19 白波の浜
  'map3_coral_shoals': ['accessory'], // 20 珊瑚の浅瀬
  'map3_seabreeze_cliffs': ['shield', 'accessory'], // 21 潮風の断崖
  'map3_surfsong_cave': ['armor'], // 22 潮騒の洞窟
  'map3_pearl_cove': ['cloak', 'accessory'], // 23 真珠の入り江
  'map8_ghost_inn': ['focus', 'cloak'], // 59 亡霊の宿場
  'map9_drift_beach': ['weapon'], // 62 漂着の砂浜
  // ★4
  'map2_sealed_reservoir': ['reach', 'focus'], // 18 封じられた貯水殿
  'map3_drowned_quarter': ['armor'], // 24 水没街区
  'map3_moontide_altar': ['focus', 'accessory'], // 25 月潮の祭壇
  'map3_ocean_palace': ['shield'], // 26 海王の宮殿
  'map4_ash_foothills': ['blade', 'assault'], // 28 灰の山麓
  'map4_obsidian_crags': ['armor', 'shield'], // 29 黒曜の岩場
  'map6_glacier_trail': ['cloak'], // 46 氷河の獣道
  'map7_spore_woods': ['ranged', 'accessory'], // 52 胞茸の森
  'map8_salt_crypt': ['cloak'], // 60 呪塩の霊廟
  'map9_tidal_canal': ['weapon'], // 63 潮紋の水路
  // ★5
  'map1_castle': ['shield'], // 15 荊冠の古城
  'map3_abyssal_trench': ['accessory'], // 27 深淵の海溝
  'map4_scorching_ascent': ['blade'], // 30 灼熱の登山道
  'map4_cloudcrest_ridge': ['ranged', 'cloak'], // 31 雲上の尾根
  'map4_meltcrystal_cavern': ['assault'], // 32 熔晶の洞穴
  'map4_thundercrest': ['cloak'], // 33 雷鳴の稜線
  'map4_starfall_spring': ['accessory'], // 34 星降る泉
  'map5_transport': ['armor'], // 37 地下搬送路
  'map5_abandoned_foundry': ['assault', 'armor'], // 38 廃棄された工廠
  'map5_autonomous_district': ['shield'], // 39 自律機関区
  'map5_sealed_corridor': ['focus'], // 40 封印回廊
  'map5_alloy_vault': ['armor'], // 41 合金の貯蔵庫
  'map7_wind_glade': ['cloak'], // 53 風胞の広場
  'map10_hall_of_echoes': ['weapon'], // 68 幻影の回廊
  'map11_pulsing_shell': ['reach', 'armor'], // 74 脈動の外殻
  // ★6
  'map4_firmament_altar': ['focus'], // 35 天蓋の祭壇
  'map4_primeval_dragon_den': ['weapon'], // 36 原初の竜窟
  'map5_central_elevator': ['shield'], // 42 中枢昇降塔
  'map5_corrosion_lab': ['reach', 'focus'], // 43 侵蝕実験棟
  'map5_ancient_city_heart': ['accessory'], // 44 古代都市の心臓
  'map6_azure_cave': ['armor'], // 47 蒼氷の竜洞
  'map9_sky_isles': ['ranged', 'cloak'], // 64 翼群の浮島
  'map10_frozen_lake': ['cloak'], // 69 氷鏡の湖
  'map11_vein_corridor': ['blade', 'assault'], // 75 血脈の回廊
  'map12_wind_gate': ['armor', 'shield'], // 80 風蝕の岩門
  'map13_lost_ruins': ['accessory'], // 85 失時の廃墟
  // ★7
  'map5_sector_zero': ['weapon'], // 45 零号封印区
  'map6_crystal_mine': ['assault', 'armor'], // 48 霜晶の鉱窟
  'map7_dream_garden': ['focus', 'accessory'], // 54 夢胞子の花園
  'map7_insect_nest': ['armor'], // 55 千蟲の巣窟
  'map9_pirate_haven': ['blade', 'reach'], // 65 潮賊の隠れ港
  'map10_black_chapel': ['cloak'], // 70 黒鏡の礼拝堂
  'map11_tidal_tunnel': ['reach'], // 76 脈水の洞道
  'map12_lightning_pass': ['ranged'], // 81 稲光の峡路
  'map13_still_corridor': ['accessory'], // 86 止刻の回廊
  'map14_archive_court': ['cloak', 'accessory'], // 90 万象の前庭
  'map15_mutant_waste': ['armor'], // 96 変生の荒地
  'map16_inverted_mesa': ['ranged', 'shield'], // 101 逆さ岩原
  // ★8
  'map6_white_ravine': ['blade', 'armor'], // 49 白嶽の渓谷
  'map7_slime_cavern': ['armor'], // 56 粘菌の大空洞
  'map8_crystal_palace': ['shield'], // 61 塩晶の地層宮
  'map9_dragon_reef': ['reach'], // 66 潮流の竜礁
  'map10_twin_temple': ['accessory'], // 71 双鏡の神殿
  'map11_predator_house': ['assault', 'reach'], // 77 捕食の温室
  'map12_hollow_cliffs': ['ranged', 'cloak'], // 82 風穴の断崖
  'map13_twin_clocktower': ['accessory'], // 87 双刻の時計塔
  'map14_silent_shelves': ['focus', 'accessory'], // 91 禁言の書架
  'map14_warded_hall': ['shield', 'accessory'], // 92 結界の閲覧室
  'map15_earth_forge': ['weapon'], // 97 錬成の地炉
  'map16_stone_gate': ['armor'], // 102 岩機の門
  // ★9
  'map6_blizzard_gates': ['reach', 'ranged'], // 50 吹雪の双関
  'map10_fairy_grove': ['ranged', 'focus'], // 72 光鏡の妖精郷
  'map11_magic_wall': ['shield', 'cloak'], // 78 拒魔の隔壁
  'map12_titan_village': ['assault', 'reach'], // 83 古巨人の集落
  'map13_rift_gate': ['cloak'], // 88 断時の関門
  'map14_radiant_gallery': ['blade', 'accessory'], // 93 光文の聖廊
  'map14_three_rings': ['blade', 'focus'], // 94 三環の記録殿
  'map15_scorched_lab': ['armor', 'accessory'], // 98 焦蝕の実験場
  'map15_automaton_works': ['assault', 'ranged'], // 99 自律兵器工房
  'map16_falling_steps': ['armor'], // 103 落界の石段
  'map16_shadow_depths': ['weapon'], // 104 逆影の竜底
  // ★10
  'map6_ice_arena': ['assault', 'shield'], // 51 砕氷の闘殿
  'map7_mycelium_maze': ['shield', 'accessory'], // 57 菌糸の大迷宮
  'map9_spear_hall': ['reach', 'ranged'], // 67 穿潮の闘殿
  'map10_sword_palace': ['blade'], // 73 裂鏡の剣殿
  'map11_genesis_chamber': ['reach', 'focus'], // 79 生命の培養殿
  'map12_dragon_peak': ['ranged', 'cloak'], // 84 天風の竜峰
  'map13_eternal_gap': ['armor', 'cloak'], // 89 永遠の狭間
  'map14_forbidden_vault': ['focus', 'accessory'], // 95 禁書の深庫
  'map15_crimson_kiln': ['blade', 'assault'], // 100 紅蓮の錬窯
  'map16_reversal_gate': ['weapon'], // 105 地殻の反転門
  // ★11
  'map17_sacred_garden': ['focus', 'accessory'], // 106 神獣の苑
  'map17_wild_plains': ['assault'], // 107 万獣の原
  'map17_primeval_woods': ['reach', 'armor'], // 108 原始の樹海
  'map18_dead_wastes': ['cloak'], // 111 死者の荒野
  'map18_army_graves': ['armor'], // 112 亡骸の軍墓
  'map18_final_marker': ['shield'], // 113 終刻の墓標
  'map19_iron_field': ['blade', 'assault'], // 116 鉄火の戦野
  'map20_stardust_drift': ['ranged', 'accessory'], // 120 星屑の漂域
  'map20_alien_nest': ['weapon'], // 121 異形の星巣
  // ★12
  'map17_frost_field': ['cloak', 'accessory'], // 109 永霜の原野
  'map17_origin_tree': ['blade', 'ranged'], // 110 生命の根源樹
  'map18_demon_keep': ['reach', 'focus'], // 114 魔族の城郭
  'map18_end_sanctum': ['assault', 'focus'], // 115 終焉の祭殿
  'map19_immortal_camp': ['armor', 'shield'], // 117 不滅兵の陣地
  'map19_blade_fort': ['weapon'], // 118 四刃の戦砦
  'map19_last_arena': ['blade', 'assault'], // 119 永劫の決戦場
  'map20_void_core': ['assault', 'ranged'], // 122 虚星の深奥
  'map20_dragon_expanses': ['blade', 'reach'], // 123 無涯の竜域
};
for (const groups of Object.values(sites)) Object.freeze(groups);
export const FIXED_DROP_SITES = Object.freeze(sites);

export function siteDropGroups(siteId) {
  if (!Object.hasOwn(FIXED_DROP_SITES, siteId)) throw Error('固定装備の地点補正が未設定です。');
  return FIXED_DROP_SITES[siteId];
}

export function siteDropLabel(siteId) {
  return siteDropGroups(siteId).map(key => DROP_GROUP_LABELS[key]).join('・') || '優遇なし';
}
