// MAP1の残り4地点。設計原本 #520・#522・#524・#526。
export const enemyTacticsSitesV3 = {
  "map1_highway": [
    "goblin",
    "m01_002",
    "cave_rat",
    "map1_kobold",
    "map1_rascal",
    "map1_malgin",
    "eq3_road_wisp",
    "eq3_ember_imp"
  ],
  "map1_field": [
    "nut_squirrel",
    "cave_rat",
    "wolf_pup",
    "map1_carabus",
    "map1_lepus",
    "map1_aper",
    "eq3_mantis",
    "eq3_stingbee",
    "eq3_bloom",
    "map1_bounty_oberon"
  ],
  "map1_valley": [
    "map1_valley_frog",
    "map1_valley_wisp",
    "map1_valley_burrower",
    "map1_valley_needlewing",
    "map1_valley_mossstag",
    "map1_valley_weaver",
    "map1_valley_hornbeetle",
    "map1_valley_greymane",
    "map1_valley_hawk",
    "map1_valley_rockscorpion",
    "map1_valley_ridgecat",
    "map1_valley_ironboar",
    "map1_bounty_grimgar"
  ],
  "map1_castle": [
    "map1_nycter",
    "map1_vesti",
    "iron_worm",
    "map1_castle_weaver",
    "m04_007",
    "map1_castle_wraith",
    "cursed_idol",
    "map1_castle_knight",
    "map1_castle_mordred",
    "map1_castle_lord"
  ]
};
export const enemyTacticsActionsV3 = {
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
  cave_rat: [
    {"id":"basic","name":"かみつき","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":70,"mp":0,"cooldown":0},
    {"id":"pounce","name":"飛びかかり","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.15,"weight":30,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":60}},
  ],
  map1_kobold: [
    {"id":"basic","name":"小槍突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.95,"weight":70,"mp":0,"cooldown":0},
    {"id":"lunge","name":"連携突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.18,"weight":30,"mp":2,"cooldown":1,"when":{"minOtherEnemies":1}},
  ],
  map1_rascal: [
    {"id":"basic","name":"投石","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.94,"weight":74,"mp":0,"cooldown":0},
    {"id":"stones","name":"石つぶて","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.46,"weight":26,"mp":1,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_malgin: [
    {"id":"basic","name":"火花","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.85,"weight":55,"mp":0,"cooldown":0},
    {"id":"flare","name":"火の粉","kind":"attack","type":"magic","element":"fire","targets":2,"power":0.49,"weight":20,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
    {"id":"buff","name":"鼓舞","kind":"buff","type":"magic","targets":"otherEnemy","weight":25,"mp":2,"cooldown":3,"selector":"highestAttack","when":{"unbuffedStat":"str","minOtherEnemies":1,"excludeEnemyIds":["map1_malgin"]},"effect":{"stat":"str","rate":0.2,"duration":2}},
  ],
  eq3_road_wisp: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"夜火の煙","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.48}],"when":{"targetLacks":"blind"}},
  ],
  eq3_ember_imp: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"火の小弾","kind":"attack","type":"magic","element":"fire","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  nut_squirrel: [
    {"id":"basic","name":"ひっかき","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.85,"weight":72,"mp":0,"cooldown":0},
    {"id":"nuts","name":"木の実投げ","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.46,"weight":28,"mp":1,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  wolf_pup: [
    {"id":"basic","name":"爪裂き","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.94,"weight":64,"mp":0,"cooldown":0},
    {"id":"fang","name":"牙の一撃","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.1,"weight":36,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.3}],"when":{"targetLacks":"bleed"}},
  ],
  map1_carabus: [
    {"id":"basic","name":"小角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.9,"weight":65,"mp":0,"cooldown":0},
    {"id":"cover","name":"殻かばい","kind":"cover","type":"physical","targets":"otherEnemy","weight":35,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map1_carabus"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map1_lepus: [
    {"id":"basic","name":"跳ね蹴り","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":100,"mp":0,"cooldown":0},
  ],
  map1_aper: [
    {"id":"basic","name":"腕振り","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.44,"weight":100,"mp":0,"cooldown":0},
  ],
  eq3_mantis: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"葉隠れ鎌","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.45}],"when":{"targetLacks":"bleed"}},
  ],
  eq3_stingbee: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"花毒針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.5}],"when":{"targetLacks":"poison"}},
  ],
  eq3_bloom: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.82,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"種飛ばし","kind":"attack","type":"magic","element":"earth","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_frog: [
    {"id":"basic","name":"跳び頭突き","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.92,"weight":65,"mp":0,"cooldown":0},
    {"id":"splash","name":"水玉はね","kind":"attack","type":"magic","element":"water","targets":2,"power":0.55,"weight":35,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_wisp: [
    {"id":"basic","name":"羽風","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.48,"weight":66,"mp":0,"cooldown":0},
    {"id":"heal","name":"風を縫う羽","kind":"heal","type":"magic","element":"wind","targets":"otherEnemy","weight":34,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"targetHpAtMost":60},"effect":{"maxHpRate":0.18},"maxUses":2},
  ],
  map1_valley_burrower: [
    {"id":"basic","name":"土潜りの爪","kind":"attack","type":"physical","element":"earth","targets":1,"power":0.93,"weight":73,"mp":0,"cooldown":0},
    {"id":"gravel","name":"礫はじき","kind":"attack","type":"physical","element":"earth","targets":2,"power":0.52,"weight":27,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_needlewing: [
    {"id":"basic","name":"飛針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.88,"weight":100,"mp":0,"cooldown":0},
  ],
  map1_valley_mossstag: [
    {"id":"basic","name":"角払い","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.91,"weight":65,"mp":0,"cooldown":0},
    {"id":"cover","name":"苔角の庇い","kind":"cover","type":"physical","targets":"otherEnemy","weight":35,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map1_valley_mossstag","map1_valley_hornbeetle"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map1_valley_weaver: [
    {"id":"basic","name":"裂糸","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.88,"weight":60,"mp":0,"cooldown":0},
    {"id":"venom","name":"毒糸巻き","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.68,"weight":21,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.32}],"when":{"targetLacks":"poison"}},
    {"id":"web","name":"絡め糸","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.37,"weight":19,"mp":3,"cooldown":2,"ailments":[{"id":"bind","rate":0.25}],"when":{"minPlayerTargets":2}},
  ],
  map1_valley_hornbeetle: [
    {"id":"basic","name":"硬角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.91,"weight":57,"mp":0,"cooldown":0},
    {"id":"cover","name":"硬殻の護り","kind":"cover","type":"physical","targets":"otherEnemy","weight":25,"mp":2,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map1_valley_mossstag","map1_valley_hornbeetle"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"sweep","name":"二連押し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.58,"weight":18,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_greymane: [
    {"id":"basic","name":"灰牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.92,"weight":56,"mp":0,"cooldown":0},
    {"id":"rend","name":"裂き牙","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.34}],"when":{"targetLacks":"bleed"}},
    {"id":"finish","name":"追い咬み","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.25,"weight":20,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"targetHpAtMost":55}},
  ],
  map1_valley_hawk: [
    {"id":"basic","name":"翼刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.91,"weight":70,"mp":0,"cooldown":0},
    {"id":"gust","name":"吹き下ろし","kind":"attack","type":"magic","element":"wind","targets":3,"power":0.48,"weight":30,"mp":3,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_rockscorpion: [
    {"id":"basic","name":"岩尾針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.93,"weight":65,"mp":0,"cooldown":0},
    {"id":"venom","name":"毒砂針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.96,"weight":35,"mp":3,"cooldown":2,"ailments":[{"id":"poison","rate":0.35}],"when":{"targetLacks":"poison"}},
  ],
  map1_valley_ridgecat: [
    {"id":"basic","name":"鉤爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.02,"weight":65,"mp":0,"cooldown":0},
    {"id":"sweep","name":"崖駆け裂き","kind":"attack","type":"physical","element":"slash","targets":2,"power":0.68,"weight":35,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_valley_ironboar: [
    {"id":"basic","name":"鉄牙の突進","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.57,"weight":100,"mp":0,"cooldown":0},
  ],
  map1_bounty_grimgar: [
    {"id":"basic","name":"巨牙","kind":"attack","type":"physical","element":"pierce","power":0.87,"weight":40,"mp":0,"cooldown":0,"targets":1},
    {"id":"rend","name":"裂牙","kind":"attack","type":"physical","element":"slash","power":1,"weight":30,"mp":3,"cooldown":1,"targets":1,"ailments":[{"id":"bleed","rate":0.5,"turns":3}],"when":{"targetLacks":"bleed"}},
    {"id":"follow","name":"血牙の追い討ち","kind":"attack","type":"physical","element":"pierce","power":1.1,"weight":20,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["bleed"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["bleed"],"multiplier":1.45}}},
    {"id":"howl","name":"咆哮","kind":"buff","type":"physical","weight":10,"mp":3,"cooldown":3,"targets":"self","stat":"str","rate":0.22,"turns":2,"when":{"unbuffedStat":"str"}},
  ],
  map1_nycter: [
    {"id":"basic","name":"翼撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.84,"weight":100,"mp":0,"cooldown":0},
  ],
  map1_vesti: [
    {"id":"basic","name":"灯火","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.8,"weight":73,"mp":0,"cooldown":0},
    {"id":"flare","name":"揺らめく灯火","kind":"attack","type":"magic","element":"fire","targets":2,"power":0.47,"weight":27,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  iron_worm: [
    {"id":"basic","name":"鉄喰い体当たり","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.73,"weight":58,"mp":0,"cooldown":0},
    {"id":"dust","name":"鉄屑巻き","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.44,"weight":24,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
    {"id":"strike","name":"地中からの噛み砕き","kind":"charge","type":"physical","element":"pierce","targets":1,"power":1.24,"weight":18,"mp":5,"cooldown":3,"selector":"highestHpRatio","when":{"fromRound":2},"release":"endOfNextRound","chargeGroup":"charge"},
  ],
  map1_castle_weaver: [
    {"id":"basic","name":"荊糸切り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.7,"weight":55,"mp":0,"cooldown":0},
    {"id":"poison","name":"毒糸","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.61,"weight":25,"mp":3,"cooldown":1,"ailments":[{"id":"poison","rate":0.35}],"when":{"targetLacks":"poison"}},
    {"id":"bind","name":"荊糸の枷","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.32,"weight":20,"mp":4,"cooldown":2,"ailments":[{"id":"bind","rate":0.22}],"when":{"minPlayerTargets":2}},
  ],
  m04_007: [
    {"id":"basic","name":"骨剣","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.73,"weight":69,"mp":0,"cooldown":0},
    {"id":"cover","name":"骨盾の構え","kind":"cover","type":"physical","targets":"otherEnemy","weight":31,"mp":2,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["m04_007","map1_castle_knight"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  map1_castle_wraith: [
    {"id":"basic","name":"影弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.73,"weight":64,"mp":0,"cooldown":0},
    {"id":"moan","name":"嘆き声","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.53,"weight":22,"mp":4,"cooldown":2,"ailments":[{"id":"fear","rate":0.28}],"when":{"targetLacks":"fear"}},
    {"id":"shade","name":"流れる影","kind":"attack","type":"magic","element":"dark","targets":2,"power":0.43,"weight":14,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  cursed_idol: [
    {"id":"basic","name":"呪石弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.71,"weight":60,"mp":0,"cooldown":0},
    {"id":"curse","name":"刻み呪い","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.5,"weight":18,"mp":4,"cooldown":3,"ailments":[{"id":"curse","rate":0.22}],"selector":"lowestHpRatio","when":{"targetHpAtMost":70,"targetLacks":"curse"},"maxUses":1},
    {"id":"ward","name":"闇鏡","kind":"buff","type":"magic","targets":"otherEnemy","weight":22,"mp":3,"cooldown":3,"selector":"highestAttack","when":{"unbuffedStat":"res","minOtherEnemies":1,"excludeEnemyIds":["cursed_idol"]},"effect":{"stat":"res","rate":0.2,"duration":2}},
  ],
  map1_castle_knight: [
    {"id":"basic","name":"荊冠斬り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":50,"mp":0,"cooldown":0},
    {"id":"cover","name":"黒騎士の護り","kind":"cover","type":"physical","targets":"otherEnemy","weight":34,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["m04_007","map1_castle_knight"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"sweep","name":"黒盾薙ぎ","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.51,"weight":16,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map1_castle_mordred: [
    {"id":"basic","name":"重斬","kind":"attack","type":"physical","element":"slash","power":0.817,"weight":45,"mp":0,"cooldown":0,"targets":3},
    {"id":"guard","name":"重甲の構え","kind":"buff","type":"physical","weight":30,"mp":3,"cooldown":3,"targets":"self","stat":"def","rate":0.3,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"sweep","name":"横薙ぎ","kind":"attack","type":"physical","element":"slash","power":0.588,"weight":15,"mp":3,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"charge","name":"城門の断撃","kind":"charge","type":"physical","element":"slash","power":1.056,"weight":10,"mp":5,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  map1_castle_lord: [
    {"id":"basic","name":"荊冠の一閃","kind":"attack","type":"physical","element":"slash","power":0.75,"weight":35,"mp":0,"cooldown":0,"targets":2},
    {"id":"briar","name":"荊鎖","kind":"attack","type":"physical","element":"slash","power":0.664,"weight":25,"mp":4,"cooldown":2,"targets":3,"ailments":[{"id":"bind","rate":0.45,"turns":2}],"when":{"minPlayerTargets":2}},
    {"id":"edict","name":"黒冠の勅令","kind":"attack","type":"magic","element":"dark","power":0.906,"weight":25,"mp":4,"cooldown":1,"targets":1,"ailments":[{"id":"curse","rate":0.65,"turns":3}],"when":{"targetLacks":"curse"}},
    {"id":"punish","name":"黒冠の断罪","kind":"attack","type":"physical","element":"blunt","power":1.1,"weight":15,"mp":5,"cooldown":2,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["curse"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["curse"],"multiplier":1.5}}},
  ],
};
