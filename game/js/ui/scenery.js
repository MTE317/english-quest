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
};

export function expeditionBattleScene(dungeonId, challenge) {
  return challenge ? 'arena' : battleScenery[dungeonId] ?? expeditionScene(dungeonId);
}
