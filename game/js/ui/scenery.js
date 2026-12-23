// 専用の風景を持たない遠征には、出発地点のフィールドを表示する。
const scenery = {
  map1_grassland: 'grassland',
  map1_well: 'cavern', map1_castle: 'temple',
  region1_b: 'cavern', region1_e: 'cavern', region1_g: 'arena',
  mossy_cave: 'cavern', twisted_tunnel: 'cavern', goblin_quarry: 'cavern', roadside_well: 'cavern',
  old_catacomb: 'cavern', amber_dig: 'cavern', crystal_hollow: 'cavern',
  ruined_fort: 'arena', ancient_library: 'library', sunken_temple: 'temple', silent_corridor: 'temple',
  clockwork_mine: 'forge', obsidian_volcano: 'cavern', windmill_village: 'town',
};

export function expeditionScene(dungeonId, challenge) {
  if (challenge) return 'arena';
  return scenery[dungeonId] ?? 'wilds';
}

// 戦闘背景だけを個別化し、出発・勝利画面や旧ダンジョンは従来の風景を保つ。
const battleScenery = {
  map8_salt_plain: 'map8-salt-plain',
  map8_ghost_inn: 'map8-ghost-inn',
  map8_salt_crypt: 'map8-salt-crypt',
  map8_crystal_palace: 'map8-crystal-palace',
  map7_spore_woods: 'map7-spore-woods',
  map7_wind_glade: 'map7-wind-glade',
  map7_dream_garden: 'map7-dream-garden',
  map7_insect_nest: 'map7-insect-nest',
  map7_slime_cavern: 'map7-slime-cavern',
  map7_mycelium_maze: 'map7-mycelium-maze',
  map6_white_ravine: 'map6-white-ravine',
  map6_blizzard_gates: 'map6-blizzard-gates',
  map6_ice_arena: 'map6-ice-arena',
  map6_glacier_trail: 'map6-glacier-trail',
  map6_azure_cave: 'map6-azure-cave',
  map6_crystal_mine: 'map6-crystal-mine',
  map1_well: 'map1-well',
  map1_woods: 'map1-woods',
  map1_old_road: 'map1-old-road',
  map1_hill: 'map1-hill',
  map1_highway: 'map1-highway',
  map1_field: 'map1-field',
  map1_valley: 'map1-valley',
  map1_castle: 'map1-castle',
  map2_sluice_ruins: 'map2-sluice-ruins',
  map2_old_catacombs: 'map2-old-catacombs',
  map2_white_quarry: 'map2-white-quarry',
  map2_misty_marsh: 'map2-misty-marsh',
  map2_stoneguard_pass: 'map2-stoneguard-pass',
  map2_blue_crystal_cave: 'map2-blue-crystal-cave',
  map2_sealed_reservoir: 'map2-sealed-reservoir',
  map2_windward_trail: 'map2-windward-trail',
  map2_forest_king_gate: 'map2-forest-king-gate',
  map3_wave_shore: 'map3-wave-shore',
  map3_coral_shoals: 'map3-coral-shoals',
  map3_seabreeze_cliffs: 'map3-seabreeze-cliffs',
  map3_surfsong_cave: 'map3-surfsong-cave',
  map3_pearl_cove: 'map3-pearl-cove',
  map3_drowned_quarter: 'map3-drowned-quarter',
  map3_moontide_altar: 'map3-moontide-altar',
  map3_ocean_palace: 'map3-ocean-palace',
  map3_abyssal_trench: 'map3-abyssal-trench',
  map4_ash_foothills: 'map4-ash-foothills',
  map4_obsidian_crags: 'map4-obsidian-crags',
  map4_scorching_ascent: 'map4-scorching-ascent',
  map4_cloudcrest_ridge: 'map4-cloudcrest-ridge',
  map4_meltcrystal_cavern: 'map4-meltcrystal-cavern',
  map4_thundercrest: 'map4-thundercrest',
  map4_starfall_spring: 'map4-starfall-spring',
  map4_firmament_altar: 'map4-firmament-altar',
  map4_primeval_dragon_den: 'map4-primeval-dragon-den',
  map5_transport: 'map5-transport',
  map5_abandoned_foundry: 'map5-abandoned-foundry',
  map5_autonomous_district: 'map5-autonomous-district',
  map5_sealed_corridor: 'map5-sealed-corridor',
  map5_alloy_vault: 'map5-alloy-vault',
  map5_central_elevator: 'map5-central-elevator',
  map5_corrosion_lab: 'map5-corrosion-lab',
  map5_ancient_city_heart: 'map5-ancient-city-heart',
  map5_sector_zero: 'map5-sector-zero',
};

export function expeditionBattleScene(dungeonId, challenge) {
  return challenge ? 'arena' : battleScenery[dungeonId] ?? expeditionScene(dungeonId);
}
