// MAP3全9地点・45種。設計 #520・#522・#524・#526。
export const enemyTacticsSitesV5 = {
  "map3_wave_shore": [
    "map3_coral_momu",
    "harpy",
    "map3_shore_kail",
    "map3_bounty_barl"
  ],
  "map3_coral_shoals": [
    "map3_coral_momu",
    "map3_shore_kail",
    "map3_coral_cerula",
    "map3_coral_shelka"
  ],
  "map3_seabreeze_cliffs": [
    "harpy",
    "wind_spirit",
    "map3_glint_lira",
    "owl_sage",
    "map3_bounty_caelum"
  ],
  "map3_surfsong_cave": [
    "map3_tide_nera",
    "map3_shore_kail",
    "wind_spirit",
    "eq3_tide_ghost",
    "map3_rime_syl",
    "map3_bounty_caelum"
  ],
  "map3_pearl_cove": [
    "map3_pearl_klav",
    "map3_pearl_niad",
    "map3_shore_kail",
    "map3_pearl_lamella",
    "map3_bounty_barl"
  ],
  "map3_drowned_quarter": [
    "map3_coral_cerula",
    "map3_drowned_ossia",
    "map3_drowned_velis",
    "eq3_drowned_marshal",
    "eq3_tide_ghost",
    "map3_drowned_neval",
    "m03_006",
    "map3_drowned_krall",
    "map3_drowned_serag",
    "map3_city_zalk",
    "map3_city_neris",
    "map3_bounty_delgis"
  ],
  "map3_moontide_altar": [
    "map3_moon_aurea",
    "map3_moon_zephyr",
    "map3_moon_selun",
    "eq3_moon_guard",
    "map3_moon_nimbis",
    "map3_moon_wisp",
    "map3_altar_selene",
    "map3_bounty_delgis"
  ],
  "map3_ocean_palace": [
    "map3_palace_glacien",
    "map3_palace_silex",
    "map3_palace_pyra",
    "map3_palace_vespa",
    "map3_palace_brass",
    "map2_reservoir_varnaga",
    "map3_palace_triton",
    "map3_palace_neptos"
  ],
  "map3_abyssal_trench": [
    "map3_trench_meruk",
    "map3_trench_moray",
    "map3_trench_nevra",
    "map3_bounty_morla"
  ]
};
export const enemyTacticsActionsV5 = {
  map3_coral_momu: [
    {"id":"basic","name":"波の体当たり","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"泡弾","kind":"attack","type":"magic","element":"water","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.48}],"when":{"targetLacks":"blind"}},
  ],
  harpy: [
    {"id":"basic","name":"爪の一撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"羽刃","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_shore_kail: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"潮爪","kind":"attack","type":"magic","element":"water","targets":1,"power":1.35,"weight":39,"mp":2,"cooldown":1},
  ],
  map3_bounty_barl: [
    {"id":"basic","name":"潮牙の連撃","kind":"attack","type":"physical","element":"pierce","power":1,"weight":40,"mp":0,"cooldown":0,"targets":1},
    {"id":"setup","name":"血潮の追牙・前兆","kind":"attack","type":"physical","element":"pierce","power":0.78,"weight":30,"mp":2,"cooldown":1,"targets":1,"ailments":[{"id":"bleed","rate":0.62,"turns":3}],"when":{"targetLacks":"bleed"}},
    {"id":"signature","name":"血潮の追牙","kind":"attack","type":"physical","element":"pierce","power":1,"weight":20,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["bleed"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["bleed"],"multiplier":1.55}}},
    {"id":"sweep","name":"潮牙の薙ぎ","kind":"attack","type":"physical","element":"blunt","power":0.7,"weight":10,"mp":3,"cooldown":2,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map3_coral_cerula: [
    {"id":"basic","name":"珊瑚鋏の突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"珊瑚の盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map3_coral_cerula"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_coral_shelka: [
    {"id":"basic","name":"珊瑚槌","kind":"attack","type":"physical","element":"blunt","power":1.05,"weight":45,"mp":0,"cooldown":0,"targets":1},
    {"id":"shell","name":"珊瑚の甲殻","kind":"buff","type":"physical","weight":30,"mp":4,"cooldown":3,"targets":"self","stat":"def","rate":0.4,"turns":3,"when":{"unbuffedStat":"def"}},
    {"id":"signature","name":"珊瑚槌崩し","kind":"charge","type":"physical","element":"blunt","power":1.5,"weight":25,"mp":4,"cooldown":3,"targets":1,"selector":"lowestHpRatio","when":{"fromRound":2},"showTarget":true},
  ],
  wind_spirit: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"風の刃","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_glint_lira: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.82,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"潮風の舞","kind":"buff","type":"magic","targets":"otherEnemy","stat":"spd","rate":0.22,"turns":3,"weight":33,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"spd","minOtherEnemies":1,"excludeEnemyIds":["map3_glint_lira"]}},
  ],
  owl_sage: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.82,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"賢羽の癒やし","kind":"heal","type":"magic","targets":"otherEnemy","weight":37,"mp":3,"cooldown":3,"rate":0.22,"selector":"lowestHpRatio","when":{"targetHpAtMost":50},"maxUses":1},
  ],
  map3_bounty_caelum: [
    {"id":"basic","name":"潮翼の切り返し","kind":"attack","type":"physical","element":"slash","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"support","name":"潮翼の追い風","kind":"buff","type":"magic","weight":25,"mp":3,"cooldown":2,"targets":"otherEnemy","stat":"spd","rate":0.3,"turns":3,"when":{"minOtherEnemies":1,"unbuffedStat":"spd"}},
    {"id":"signature","name":"潮翼の暴風","kind":"attack","type":"magic","element":"wind","power":0.65,"weight":25,"mp":4,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map3_tide_nera: [
    {"id":"basic","name":"水弾","kind":"attack","type":"magic","element":"water","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"反響水弾","kind":"attack","type":"magic","element":"water","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_tide_ghost: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"波間の霜","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
    {"id":"spellFan","name":"氷弾の拡散","kind":"attack","type":"magic","element":"ice","targets":2,"power":0.57,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_rime_syl: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"洞氷の鎖","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
  ],
  map3_pearl_klav: [
    {"id":"basic","name":"真珠殻の一撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"真珠殻割り","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.35,"weight":30,"mp":2,"cooldown":1},
    {"id":"shell","name":"真珠殻の守り","kind":"buff","type":"physical","targets":"self","weight":15,"mp":2,"cooldown":3,"selector":"self","when":{"unbuffedStat":"def"},"effect":{"stat":"def","rate":0.25,"duration":2}},
  ],
  map3_pearl_niad: [
    {"id":"basic","name":"水弾","kind":"attack","type":"magic","element":"water","targets":1,"power":0.82,"weight":64,"mp":0,"cooldown":0},
    {"id":"signature","name":"真珠の水輪","kind":"heal","type":"magic","targets":"otherEnemy","weight":36,"mp":3,"cooldown":2,"rate":0.2,"selector":"lowestHpRatio","when":{"targetHpAtMost":60},"maxUses":2},
  ],
  map3_pearl_lamella: [
    {"id":"basic","name":"石弾","kind":"attack","type":"magic","element":"earth","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"潮藻の膜","kind":"buff","type":"magic","targets":"otherEnemy","stat":"res","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"res","minOtherEnemies":1,"excludeEnemyIds":["map3_pearl_lamella"]}},
  ],
  map3_drowned_ossia: [
    {"id":"basic","name":"沈骨の剣","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"沈骨の守り","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map3_drowned_ossia"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  map3_drowned_velis: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"沈没の呪詛","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"curse","rate":0.3}],"when":{"targetLacks":"curse"},"maxUses":1},
  ],
  eq3_drowned_marshal: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"水葬の盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":37,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["eq3_drowned_marshal"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map3_drowned_neval: [
    {"id":"basic","name":"沈潮の牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"沈街の槍","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.25,"weight":28,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":70}},
    {"id":"suppress","name":"牽制射","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.56,"weight":17,"mp":2,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  m03_006: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"海蛇の渦","kind":"attack","type":"magic","element":"water","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_drowned_krall: [
    {"id":"basic","name":"深貝の鋏突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"錆殻の毒針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
  ],
  map3_drowned_serag: [
    {"id":"basic","name":"沈都騎兵の斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"呪痕の刃・前兆","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"curse","rate":0.3}],"when":{"targetLacks":"curse"},"maxUses":1},
    {"id":"signature","name":"呪痕の刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"curse","afterPlayerActionSinceStatus":"curse"},"conditionalPower":{"status":"curse","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  map3_city_zalk: [
    {"id":"basic","name":"沈門剣","kind":"attack","type":"physical","element":"slash","power":0.95,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"snipe","name":"沈門の追撃","kind":"attack","type":"physical","element":"pierce","power":1.35,"weight":35,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
    {"id":"sweep","name":"沈門の横薙ぎ","kind":"attack","type":"physical","element":"blunt","power":0.75,"weight":15,"mp":3,"cooldown":2,"targets":2,"when":{"minPlayerTargets":2}},
  ],
  map3_city_neris: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","power":0.95,"weight":35,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"fist","name":"霊拳","element":"blunt","power":0.65,"targets":1}},
    {"id":"curse","name":"沈都の呪印","kind":"attack","type":"magic","element":"dark","power":0.6,"weight":30,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"curse","rate":0.65,"turns":3}],"when":{"targetLacks":"curse"}},
    {"id":"punish","name":"沈都の鎮魂","kind":"attack","type":"magic","element":"dark","power":1.1,"weight":25,"mp":5,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["curse"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["curse"],"multiplier":1.5}}},
    {"id":"sweep","name":"沈都の闇波","kind":"attack","type":"magic","element":"dark","power":0.65,"weight":10,"mp":4,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map3_bounty_delgis: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"signature","name":"沈鐘の氷葬","kind":"attack","type":"magic","element":"ice","power":0.85,"weight":30,"mp":4,"cooldown":2,"targets":1,"ailments":[{"id":"freeze","rate":0.4,"turns":2}],"when":{"targetLacks":"freeze"}},
    {"id":"spellFan","name":"闇弾の拡散","kind":"attack","type":"magic","element":"dark","power":0.57,"weight":20,"mp":3,"cooldown":1,"targets":2,"when":{"minPlayerTargets":2}},
  ],
  map3_moon_aurea: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"月光の祝福","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  map3_moon_zephyr: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"月風の輪","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_moon_selun: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"潮月の加護","kind":"buff","type":"magic","targets":"otherEnemy","stat":"mag","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"mag","minOtherEnemies":1,"excludeEnemyIds":["map3_moon_selun"]}},
  ],
  eq3_moon_guard: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"月獣の加護","kind":"buff","type":"magic","targets":"otherEnemy","stat":"mag","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"mag","minOtherEnemies":1,"excludeEnemyIds":["eq3_moon_guard"]}},
  ],
  map3_moon_nimbis: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":1,"weight":52,"mp":0,"cooldown":0},
    {"id":"signature","name":"月雷の拘束","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":35,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
    {"id":"disrupt","name":"月雷の拘束・拡散","kind":"attack","type":"magic","element":"thunder","targets":2,"power":0.42,"weight":13,"mp":3,"cooldown":3,"ailments":[{"id":"paralysis","rate":0.2}],"when":{"minPlayerTargets":2}},
  ],
  map3_moon_wisp: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"月影の呪印","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"curse","rate":0.3}],"when":{"targetLacks":"curse"},"maxUses":1},
  ],
  map3_altar_selene: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","power":0.9,"weight":40,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"staff","name":"月杖打ち","element":"blunt","power":0.65,"targets":1}},
    {"id":"blessing","name":"月潮の祝福","kind":"buff","type":"magic","weight":25,"mp":4,"cooldown":3,"targets":"self","stat":"mag","rate":0.35,"turns":3,"when":{"unbuffedStat":"mag"}},
    {"id":"thunder","name":"月潮の天雷","kind":"attack","type":"magic","element":"thunder","power":0.85,"weight":25,"mp":4,"cooldown":1,"targets":3,"ailments":[{"id":"paralysis","rate":0.25,"turns":3}],"when":{"minPlayerTargets":2}},
    {"id":"sweep","name":"月光の波","kind":"attack","type":"magic","element":"light","power":0.75,"weight":10,"mp":5,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map3_palace_glacien: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"氷華散弾","kind":"attack","type":"magic","element":"ice","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_palace_silex: [
    {"id":"basic","name":"礁石の角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"王宮の槍盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map3_palace_silex"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  map3_palace_pyra: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"蒼炎の輪","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
    {"id":"spellFan","name":"火弾の拡散","kind":"attack","type":"magic","element":"fire","targets":2,"power":0.57,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_palace_vespa: [
    {"id":"basic","name":"潮牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"護王の突進","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.4,"weight":37,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
  ],
  map3_palace_brass: [
    {"id":"basic","name":"床の槌","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"青銅の守護","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map3_palace_brass"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map2_reservoir_varnaga: [
    {"id":"basic","name":"水蛇の牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"追毒水牙・前兆","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
    {"id":"signature","name":"追毒水牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"poison","afterPlayerActionSinceStatus":"poison"},"conditionalPower":{"status":"poison","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  map3_palace_triton: [
    {"id":"basic","name":"潮門の槍突き","kind":"attack","type":"physical","element":"pierce","power":0.95,"weight":45,"mp":0,"cooldown":0,"targets":1},
    {"id":"triple","name":"潮門三叉槍","kind":"attack","type":"physical","element":"pierce","power":1.35,"weight":35,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","displayHits":3},
    {"id":"sweep","name":"潮門の薙ぎ","kind":"attack","type":"physical","element":"blunt","power":0.75,"weight":20,"mp":3,"cooldown":2,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map3_palace_neptos: [
    {"id":"basic","name":"海王の三叉槍","kind":"attack","type":"physical","element":"pierce","power":0.875,"weight":45,"mp":0,"cooldown":0,"targets":3},
    {"id":"sweep","name":"海王の横薙ぎ","kind":"attack","type":"physical","element":"blunt","power":0.66,"weight":25,"mp":3,"cooldown":1,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"tide","name":"潮流弾","kind":"attack","type":"magic","element":"water","power":0.8,"weight":20,"mp":4,"cooldown":1,"targets":2,"when":{"selfHpAtMost":60}},
    {"id":"signature","name":"海王の大津波","kind":"charge","type":"magic","element":"water","power":1.056,"weight":10,"mp":7,"cooldown":3,"targets":"all","when":{"fromRound":2,"selfHpAtMost":60},"showTarget":true,"priority":1,"priorityOnce":true},
  ],
  map3_trench_meruk: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"深淵の囁き","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"silence","rate":0.4}],"when":{"targetLacks":"silence"}},
  ],
  map3_trench_moray: [
    {"id":"basic","name":"深溝の牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"深海の追牙・前兆","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
    {"id":"signature","name":"深海の追牙","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"poison","afterPlayerActionSinceStatus":"poison"},"conditionalPower":{"status":"poison","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  map3_trench_nevra: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"深淵の瘴触手","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
  ],
  map3_bounty_morla: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","power":1,"weight":55,"mp":0,"cooldown":0,"targets":1},
    {"id":"sweep","name":"深淵の魔弾","kind":"attack","type":"magic","element":"none","power":0.7,"weight":25,"mp":3,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
    {"id":"signature","name":"暗海の圧潰","kind":"charge","type":"magic","element":"dark","power":0.8,"weight":20,"mp":4,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
};
