// MAP2全9地点・48種。設計 #520・#522・#526。
export const enemyTacticsSitesV4 = {
  "map2_sluice_ruins": [
    "marsh_frog",
    "mud_slime",
    "wisp_dragonfly",
    "stone_statue",
    "paper_golem"
  ],
  "map2_old_catacombs": [
    "skeleton",
    "poison_spider",
    "eq3_road_wisp",
    "bog_zombie",
    "wandering_armor",
    "fire_lizard",
    "dark_crow",
    "ice_ghost",
    "map2_catacombs_verm",
    "map2_catacombs_nox",
    "map2_bounty_morvan"
  ],
  "map2_white_quarry": [
    "goblin",
    "m01_002",
    "eq3_spark_golem",
    "stone_statue",
    "map2_bounty_gald"
  ],
  "map2_misty_marsh": [
    "mud_slime",
    "wisp_dragonfly",
    "poison_spider",
    "marsh_frog",
    "poison_cap",
    "m02_001"
  ],
  "map2_stoneguard_pass": [
    "skeleton",
    "fort_bandit",
    "eq3_stone_young",
    "stone_statue",
    "paper_golem",
    "map2_pass_grondel"
  ],
  "map2_blue_crystal_cave": [
    "stone_statue",
    "paper_golem",
    "eq3_crystal_fae",
    "wind_spirit",
    "living_tome",
    "rogue_mage",
    "map2_bounty_gald"
  ],
  "map2_sealed_reservoir": [
    "m03_001",
    "exp_moonlit_lake_2",
    "m03_002",
    "eq3_reservoir_jelly",
    "map2_reservoir_varnaga",
    "map2_reservoir_aquaguard",
    "map2_reservoir_mirage_wraith",
    "map2_bounty_naglas"
  ],
  "map2_windward_trail": [
    "canyon_wolf",
    "harpy",
    "wind_spirit",
    "owl_sage",
    "map2_trail_valstorm",
    "map2_bounty_aerok"
  ],
  "map2_forest_king_gate": [
    "canyon_wolf",
    "wind_spirit",
    "rock_troll",
    "owl_sage",
    "kamaitachi",
    "thunderbird",
    "map3_pearl_lamella",
    "map2_gate_bulk",
    "map2_gate_sylvan"
  ]
};
export const enemyTacticsActionsV4 = {
  marsh_frog: [
    {"id":"basic","name":"舌打ち","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"跳水蹴り","kind":"attack","type":"physical","element":"water","targets":1,"power":1.35,"weight":39,"mp":2,"cooldown":1},
  ],
  mud_slime: [
    {"id":"basic","name":"泥の体当たり","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":50,"mp":0,"cooldown":0},
    {"id":"signature","name":"泥鎧","kind":"buff","type":"physical","targets":"self","stat":"def","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":2,"when":{"targetNotBuffed":"def"}},
    {"id":"heavy","name":"打撃の重撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.42,"weight":21,"mp":2,"cooldown":1},
  ],
  wisp_dragonfly: [
    {"id":"basic","name":"尾針突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"旋風翅","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  stone_statue: [
    {"id":"basic","name":"石の拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"石盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":37,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["stone_statue"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  paper_golem: [
    {"id":"basic","name":"紙の刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"紙吹雪","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.48}],"when":{"targetLacks":"blind"}},
  ],
  skeleton: [
    {"id":"basic","name":"骨の剣","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"骨殴り","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.35,"weight":39,"mp":2,"cooldown":1},
  ],
  poison_spider: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"毒牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
  ],
  eq3_road_wisp: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"夜火の煙","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.48}],"when":{"targetLacks":"blind"}},
  ],
  bog_zombie: [
    {"id":"basic","name":"腕でたたく","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":48,"mp":0,"cooldown":0},
    {"id":"signature","name":"腐爪","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.82,"weight":32,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.62}],"when":{"targetLacks":"bleed"}},
    {"id":"heavy","name":"打撃の重撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.42,"weight":20,"mp":2,"cooldown":1},
  ],
  wandering_armor: [
    {"id":"basic","name":"剣の一閃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"空鎧の盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["wandering_armor"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  fire_lizard: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"火炎舌","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.52,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  dark_crow: [
    {"id":"basic","name":"くちばし突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"夜羽","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.4}],"when":{"targetLacks":"blind"}},
  ],
  ice_ghost: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"霜の息","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
  ],
  map2_catacombs_verm: [
    {"id":"basic","name":"鐘盾の打撃","kind":"attack","type":"physical","element":"blunt","power":0.95,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"guard","name":"骨鐘の守り","kind":"buff","type":"physical","weight":30,"mp":3,"cooldown":3,"targets":"self","stat":"def","rate":0.35,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"sweep","name":"骨鐘薙ぎ","kind":"attack","type":"physical","element":"slash","power":0.65,"weight":20,"mp":3,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map2_catacombs_nox: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","power":0.65,"weight":40,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"candlestick","name":"燭台打ち","element":"blunt","power":0.65,"targets":1}},
    {"id":"sweep","name":"冥火の波","kind":"attack","type":"magic","element":"dark","power":0.39,"weight":25,"mp":4,"cooldown":1,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"focus","name":"冥燭の詠唱","kind":"buff","type":"magic","weight":20,"mp":3,"cooldown":3,"targets":"self","stat":"mag","rate":0.3,"turns":2,"when":{"unbuffedStat":"mag"}},
    {"id":"signature","name":"冥燭の夜","kind":"charge","type":"magic","element":"dark","power":0.764,"weight":15,"mp":7,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  map2_bounty_morvan: [
    {"id":"basic","name":"骨灯の一撃","kind":"attack","type":"physical","element":"slash","power":1,"weight":40,"mp":0,"cooldown":0,"targets":1},
    {"id":"setup","name":"墓灯刈り・前兆","kind":"attack","type":"physical","element":"slash","power":0.78,"weight":30,"mp":2,"cooldown":1,"targets":1,"ailments":[{"id":"curse","rate":0.3,"turns":3}],"when":{"targetLacks":"curse"}},
    {"id":"signature","name":"墓灯刈り","kind":"attack","type":"physical","element":"slash","power":1,"weight":30,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["curse"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["curse"],"multiplier":1.55}}},
  ],
  goblin: [
    {"id":"basic","name":"棍棒打ち","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.9,"weight":55,"mp":0,"cooldown":0},
    {"id":"crush","name":"力まかせの一撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.18,"weight":25,"mp":2,"cooldown":1},
    {"id":"focus","name":"気合い","kind":"buff","type":"physical","targets":"self","weight":20,"mp":2,"cooldown":3,"selector":"self","when":{"unbuffedStat":"str"},"effect":{"stat":"str","rate":0.2,"duration":2}},
  ],
  m01_002: [
    {"id":"basic","name":"古剣斬り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.88,"weight":55,"mp":0,"cooldown":0},
    {"id":"sand","name":"砂かけ斬り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.7,"weight":25,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.35}],"when":{"targetLacks":"blind"}},
    {"id":"sweep","name":"払う刃","kind":"attack","type":"physical","element":"slash","targets":2,"power":0.58,"weight":20,"mp":3,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  eq3_spark_golem: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":48,"mp":0,"cooldown":0},
    {"id":"signature","name":"帯電の石拳","kind":"attack","type":"physical","element":"thunder","targets":1,"power":0.82,"weight":32,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
    {"id":"heavy","name":"打撃の重撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.42,"weight":20,"mp":2,"cooldown":1},
  ],
  map2_bounty_gald: [
    {"id":"basic","name":"石拳","kind":"attack","type":"physical","element":"blunt","power":1.04,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"shell","name":"晶殻の硬化","kind":"buff","type":"physical","weight":25,"mp":3,"cooldown":3,"targets":"self","stat":"def","rate":0.3,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"signature","name":"晶殻落とし","kind":"charge","type":"physical","element":"blunt","power":1.82,"weight":25,"mp":4,"cooldown":3,"targets":1,"selector":"lowestHpRatio","when":{"fromRound":2},"showTarget":true},
  ],
  poison_cap: [
    {"id":"basic","name":"胞子ぶつけ","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.82,"weight":66,"mp":0,"cooldown":0},
    {"id":"spores","name":"毒胞子","kind":"attack","type":"magic","element":"earth","targets":2,"power":0.49,"weight":34,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.3}],"when":{"minPlayerTargets":2}},
  ],
  m02_001: [
    {"id":"basic","name":"水弾","kind":"attack","type":"magic","element":"water","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"触手の電撃","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
  ],
  fort_bandit: [
    {"id":"basic","name":"短剣突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"足止めの槍","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.25,"weight":33,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":60}},
  ],
  eq3_stone_young: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"石柱落とし","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.3,"weight":29,"mp":3,"cooldown":2,"when":{}},
  ],
  map2_pass_grondel: [
    {"id":"basic","name":"岩拳","kind":"attack","type":"physical","element":"blunt","power":1,"weight":45,"mp":0,"cooldown":0,"targets":1},
    {"id":"signature","name":"岩砕きの大拳","kind":"charge","type":"physical","element":"blunt","power":1.306,"weight":30,"mp":4,"cooldown":3,"targets":1,"selector":"lowestHpRatio","when":{"fromRound":2},"showTarget":true},
    {"id":"finisher","name":"追い砕き","kind":"attack","type":"physical","element":"blunt","power":1.15,"weight":25,"mp":3,"cooldown":2,"targets":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":40}},
  ],
  eq3_crystal_fae: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"氷晶の輪","kind":"attack","type":"magic","element":"ice","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  wind_spirit: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"風の刃","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  living_tome: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"禁書の封文","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"silence","rate":0.4}],"when":{"targetLacks":"silence"}},
  ],
  rogue_mage: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"氷の扇","kind":"attack","type":"magic","element":"ice","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  m03_001: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"亡霊の叫び","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"fear","rate":0.4}],"when":{"targetLacks":"fear"}},
  ],
  exp_moonlit_lake_2: [
    {"id":"basic","name":"水弾","kind":"attack","type":"magic","element":"water","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"月影の電触手","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
  ],
  m03_002: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"鉄塊落とし","kind":"attack","type":"physical","element":"earth","targets":1,"power":1.3,"weight":29,"mp":3,"cooldown":2,"when":{}},
  ],
  eq3_reservoir_jelly: [
    {"id":"basic","name":"水弾","kind":"attack","type":"magic","element":"water","targets":1,"power":0.82,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"水圧泡","kind":"attack","type":"magic","element":"water","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map2_reservoir_varnaga: [
    {"id":"basic","name":"水蛇の牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"追毒水牙・前兆","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
    {"id":"signature","name":"追毒水牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"poison","afterPlayerActionSinceStatus":"poison"},"conditionalPower":{"status":"poison","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  map2_reservoir_aquaguard: [
    {"id":"basic","name":"石の大腕","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"水門の盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map2_reservoir_aquaguard"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map2_reservoir_mirage_wraith: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"幻水の氷縛","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
  ],
  map2_bounty_naglas: [
    {"id":"basic","name":"渦潮の頭突き","kind":"attack","type":"physical","element":"blunt","power":0.6,"weight":55,"mp":0,"cooldown":0,"targets":2},
    {"id":"current","name":"底渦の水流","kind":"attack","type":"magic","element":"water","power":0.65,"weight":25,"mp":3,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
    {"id":"signature","name":"底渦大波","kind":"charge","type":"magic","element":"water","power":0.8,"weight":20,"mp":4,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  canyon_wolf: [
    {"id":"basic","name":"裂爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"裂牙","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.62}],"when":{"targetLacks":"bleed"}},
  ],
  harpy: [
    {"id":"basic","name":"爪の一撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"羽刃","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  owl_sage: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.82,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"賢羽の癒やし","kind":"heal","type":"magic","targets":"otherEnemy","weight":37,"mp":3,"cooldown":3,"rate":0.22,"selector":"lowestHpRatio","when":{"targetHpAtMost":50},"maxUses":1},
  ],
  map2_trail_valstorm: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","power":0.855,"weight":45,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"wing","name":"翼打ち","element":"blunt","power":0.65,"targets":1}},
    {"id":"tailwind","name":"追い風","kind":"buff","type":"magic","weight":25,"mp":3,"cooldown":3,"targets":"self","stat":"spd","rate":0.35,"turns":3,"when":{"unbuffedStat":"spd"}},
    {"id":"rush","name":"疾風の急降下","kind":"attack","type":"physical","element":"pierce","power":1.2,"weight":20,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio"},
    {"id":"spellFan","name":"風刃の拡散","kind":"attack","type":"magic","element":"wind","power":0.733,"weight":10,"mp":4,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map2_bounty_aerok: [
    {"id":"basic","name":"裂風の爪突き","kind":"attack","type":"physical","element":"pierce","power":1,"weight":55,"mp":0,"cooldown":0,"targets":1},
    {"id":"signature","name":"裂風の急降下","kind":"attack","type":"physical","element":"pierce","power":1.4,"weight":35,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":65}},
    {"id":"sweep","name":"裂風の翼","kind":"attack","type":"physical","element":"blunt","power":0.7,"weight":10,"mp":3,"cooldown":2,"targets":2,"when":{"minPlayerTargets":2}},
  ],
  rock_troll: [
    {"id":"basic","name":"岩こん棒","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":64,"mp":0,"cooldown":0},
    {"id":"signature","name":"岩腕振り下ろし","kind":"charge","type":"physical","element":"blunt","targets":1,"power":1.82,"weight":36,"mp":4,"cooldown":3,"chargeGroup":"charge","selector":"lowestHpRatio","release":"endOfNextRound","when":{"fromRound":2}},
  ],
  kamaitachi: [
    {"id":"basic","name":"爪の一撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"三日月風刃","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.65,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  thunderbird: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"雷羽","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
    {"id":"spellFan","name":"雷弾の拡散","kind":"attack","type":"magic","element":"thunder","targets":3,"power":0.48,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_pearl_lamella: [
    {"id":"basic","name":"石弾","kind":"attack","type":"magic","element":"earth","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"潮藻の膜","kind":"buff","type":"magic","targets":"otherEnemy","stat":"res","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"res","minOtherEnemies":1,"excludeEnemyIds":["map3_pearl_lamella"]}},
  ],
  map2_gate_bulk: [
    {"id":"basic","name":"根の拳","kind":"attack","type":"physical","element":"blunt","power":0.55,"weight":50,"mp":0,"cooldown":0,"targets":"all"},
    {"id":"signature","name":"樹皮の鎧","kind":"buff","type":"physical","weight":30,"mp":3,"cooldown":2,"targets":"self","stat":"def","rate":0.3,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"roots","name":"根絡み","kind":"attack","type":"physical","element":"earth","power":0.65,"weight":20,"mp":3,"cooldown":2,"targets":3,"ailments":[{"id":"bind","rate":0.6,"turns":2}],"when":{"minPlayerTargets":2}},
  ],
  map2_gate_sylvan: [
    {"id":"basic","name":"森王の拳","kind":"attack","type":"physical","element":"blunt","power":0.875,"weight":40,"mp":0,"cooldown":0,"targets":2},
    {"id":"roots","name":"森王の根","kind":"attack","type":"physical","element":"earth","power":0.75,"weight":25,"mp":3,"cooldown":2,"targets":3,"ailments":[{"id":"bind","rate":0.45,"turns":2}],"when":{"minPlayerTargets":2}},
    {"id":"bark","name":"深緑の樹皮","kind":"buff","type":"magic","weight":15,"mp":3,"cooldown":3,"targets":"self","stat":"def","rate":0.25,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"regrowth","name":"生命の芽吹き","kind":"heal","type":"magic","weight":20,"mp":6,"cooldown":3,"maxUses":2,"targets":"self","rate":0.15,"when":{"selfHpAtMost":60,"targetHpAtMost":60}},
  ],
};
