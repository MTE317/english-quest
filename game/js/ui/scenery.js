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
};

export function expeditionBattleScene(dungeonId, challenge) {
  return challenge ? 'arena' : battleScenery[dungeonId] ?? expeditionScene(dungeonId);
}
