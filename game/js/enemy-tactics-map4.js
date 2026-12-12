// MAP4全9地点・47種。設計 #520・#522・#524・#526。
export const enemyTacticsSitesV6 = {
  "map4_ash_foothills": [
    "map4_ash_drake",
    "map4_ash_hound",
    "iron_worm",
    "eq3_ash_beetle",
    "map4_ash_mont",
    "map4_ash_ignis",
    "map4_bounty_ashkarn"
  ],
  "map4_obsidian_crags": [
    "map4_obsid_sord",
    "iron_worm",
    "map4_obsid_quarn",
    "cursed_idol",
    "map4_bounty_obsidurn"
  ],
  "map4_scorching_ascent": [
    "map4_flame_flit",
    "map4_flame_kardra",
    "eq3_flame_demon",
    "map4_flame_ignel",
    "map4_ash_ignis",
    "map4_bounty_ashkarn"
  ],
  "map4_cloudcrest_ridge": [
    "map4_cloud_nival",
    "map4_cloud_lumiel",
    "eq3_frost_bird",
    "map4_cloud_safir",
    "map4_cloud_zeon",
    "map4_bounty_stellar"
  ],
  "map4_meltcrystal_cavern": [
    "map4_melt_kryot",
    "map1_castle_weaver",
    "eq3_coolant_slime",
    "map4_melt_volk",
    "map4_melt_shara",
    "map4_bounty_obsidurn"
  ],
  "map4_thundercrest": [
    "map4_ridge_volten",
    "map4_ridge_ravok",
    "map4_ridge_olarn",
    "map4_ridge_throm",
    "map4_ridge_zaig"
  ],
  "map4_starfall_spring": [
    "map4_cloud_lumiel",
    "map4_spring_lumi",
    "map3_trench_reference_mola",
    "eq3_star_fairy",
    "map4_cloud_zeon",
    "map4_cloud_nival",
    "map4_spring_aster",
    "map4_bounty_stellar"
  ],
  "map4_firmament_altar": [
    "map4_sky_aurion",
    "map3_trench_reference_mola",
    "map4_sky_draen",
    "map4_sky_solfer",
    "map4_canopy_orion",
    "map4_canopy_caeloth"
  ],
  "map4_primeval_dragon_den": [
    "map4_den_rhodra",
    "map4_den_ohrun",
    "eq3_frost_dragon",
    "map4_den_rugath",
    "map4_den_baruk",
    "map4_den_ryuzan",
    "map4_bounty_kaized"
  ]
};
export const enemyTacticsActionsV6 = {
  map4_ash_drake: [
    {"id":"basic","name":"灰竜の爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"灰爪","kind":"attack","type":"physical","element":"fire","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
  ],
  map4_ash_hound: [
    {"id":"basic","name":"灰噛み","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"焦痕噛み・前兆","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
    {"id":"signature","name":"焦痕噛み","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"burn","afterPlayerActionSinceStatus":"burn"},"conditionalPower":{"status":"burn","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  iron_worm: [
    {"id":"basic","name":"鉄喰い体当たり","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.73,"weight":58,"mp":0,"cooldown":0},
    {"id":"dust","name":"鉄屑巻き","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.44,"weight":24,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
    {"id":"strike","name":"地中からの噛み砕き","kind":"charge","type":"physical","element":"pierce","targets":1,"power":1.24,"weight":18,"mp":5,"cooldown":3,"selector":"highestHpRatio","when":{"fromRound":2},"release":"endOfNextRound","chargeGroup":"charge"},
  ],
  eq3_ash_beetle: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"火針","kind":"attack","type":"physical","element":"fire","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
  ],
  map4_ash_mont: [
    {"id":"basic","name":"煤色の斬り払い","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"灰渡りの号令","kind":"buff","type":"physical","targets":"otherEnemy","stat":"str","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"str","minOtherEnemies":1,"excludeEnemyIds":["map4_ash_mont"]}},
  ],
  map4_ash_ignis: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"灼灰息","kind":"attack","type":"magic","element":"fire","targets":2,"power":0.72,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_bounty_ashkarn: [
    {"id":"basic","name":"灰翼の爪","kind":"attack","type":"physical","element":"slash","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"signature","name":"灰翼炎嵐","kind":"attack","type":"magic","element":"fire","power":0.65,"weight":35,"mp":4,"cooldown":2,"targets":3,"ailments":[{"id":"burn","rate":0.55,"turns":3}],"when":{"minPlayerTargets":2}},
    {"id":"sweep","name":"灰翼の尾","kind":"attack","type":"physical","element":"blunt","power":0.7,"weight":15,"mp":3,"cooldown":1,"targets":2,"when":{"minPlayerTargets":2}},
  ],
  map4_obsid_sord: [
    {"id":"basic","name":"石鎚","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":70,"mp":0,"cooldown":0},
    {"id":"signature","name":"黒晶の巨拳","kind":"charge","type":"physical","element":"blunt","targets":1,"power":1.82,"weight":30,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2},"selector":"lowestHpRatio"},
  ],
  map4_obsid_quarn: [
    {"id":"basic","name":"黒曜拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"黒曜盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":37,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map4_obsid_quarn"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  cursed_idol: [
    {"id":"basic","name":"呪石弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.71,"weight":60,"mp":0,"cooldown":0},
    {"id":"curse","name":"刻み呪い","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.5,"weight":18,"mp":4,"cooldown":3,"ailments":[{"id":"curse","rate":0.22}],"selector":"lowestHpRatio","when":{"targetHpAtMost":70,"targetLacks":"curse"},"maxUses":1},
    {"id":"ward","name":"闇鏡","kind":"buff","type":"magic","targets":"otherEnemy","weight":22,"mp":3,"cooldown":3,"selector":"highestAttack","when":{"unbuffedStat":"res","minOtherEnemies":1,"excludeEnemyIds":["cursed_idol"]},"effect":{"stat":"res","rate":0.2,"duration":2}},
  ],
  map4_bounty_obsidurn: [
    {"id":"basic","name":"黒晶鎚","kind":"attack","type":"physical","element":"blunt","power":1.04,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"heavy","name":"黒晶の重撃","kind":"attack","type":"physical","element":"blunt","power":1.42,"weight":30,"mp":2,"cooldown":1,"targets":1,"selector":"lowestHpRatio"},
    {"id":"signature","name":"黒晶地震","kind":"charge","type":"physical","element":"earth","power":0.8,"weight":20,"mp":4,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  map4_flame_flit: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.82,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"火粉","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_flame_kardra: [
    {"id":"basic","name":"火竜尾","kind":"attack","type":"physical","element":"slash","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"灼熱尾刃","kind":"attack","type":"physical","element":"slash","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_flame_demon: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"灼熱の舌","kind":"attack","type":"magic","element":"fire","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
    {"id":"spellFan","name":"火弾の拡散","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.57,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_flame_ignel: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":65,"mp":0,"cooldown":0},
    {"id":"signature","name":"火竜の焔","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.57,"weight":35,"mp":3,"cooldown":2,"when":{"minPlayerTargets":2},"ailments":[{"id":"burn","rate":0.3}]},
  ],
  map4_cloud_nival: [
    {"id":"basic","name":"雲翼の羽刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"霜翼","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
  ],
  map4_cloud_lumiel: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"雲上の癒光","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  eq3_frost_bird: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"凍羽","kind":"attack","type":"magic","element":"ice","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_cloud_safir: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.82,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"蒼空の舞","kind":"buff","type":"magic","targets":"otherEnemy","stat":"spd","rate":0.22,"turns":3,"weight":33,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"spd","minOtherEnemies":1,"excludeEnemyIds":["map4_cloud_safir"]}},
  ],
  map4_cloud_zeon: [
    {"id":"basic","name":"天獅子の角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"星角の狙撃","kind":"attack","type":"physical","element":"light","targets":1,"power":1.25,"weight":28,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":70}},
    {"id":"suppress","name":"牽制射","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.56,"weight":17,"mp":2,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map4_bounty_stellar: [
    {"id":"basic","name":"星爪","kind":"attack","type":"physical","element":"slash","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"support","name":"星爪の祝光","kind":"buff","type":"magic","weight":20,"mp":3,"cooldown":3,"targets":"otherEnemy","stat":"mag","rate":0.3,"turns":3,"when":{"minOtherEnemies":1,"unbuffedStat":"mag"}},
    {"id":"signature","name":"星爪の光陣","kind":"attack","type":"magic","element":"light","power":0.9,"weight":30,"mp":4,"cooldown":1,"targets":2,"selector":"lowestHpRatio"},
  ],
  map4_melt_kryot: [
    {"id":"basic","name":"熔晶拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"冷却晶の壁","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map4_melt_kryot"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  map1_castle_weaver: [
    {"id":"basic","name":"荊糸切り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.7,"weight":55,"mp":0,"cooldown":0},
    {"id":"poison","name":"毒糸","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.61,"weight":25,"mp":3,"cooldown":1,"ailments":[{"id":"poison","rate":0.35}],"when":{"targetLacks":"poison"}},
    {"id":"bind","name":"荊糸の枷","kind":"attack","type":"physical","element":"blunt","targets":3,"power":0.32,"weight":20,"mp":4,"cooldown":2,"ailments":[{"id":"bind","rate":0.22}],"when":{"minPlayerTargets":2}},
  ],
  eq3_coolant_slime: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"冷却霧","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":2,"ailments":[{"id":"freeze","rate":0.3}],"when":{"targetLacks":"freeze"}},
  ],
  map4_melt_volk: [
    {"id":"basic","name":"鉱柱の一撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":65,"mp":0,"cooldown":0},
    {"id":"signature","name":"熔晶落とし","kind":"attack","type":"physical","element":"earth","targets":1,"power":1.3,"weight":35,"mp":3,"cooldown":2,"ailments":[{"id":"stun","rate":0.25}]},
  ],
  map4_melt_shara: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"熔光輪","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_ridge_volten: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"雷鱗の息","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
    {"id":"spellFan","name":"雷弾の拡散","kind":"attack","type":"magic","element":"thunder","targets":3,"power":0.57,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_ridge_ravok: [
    {"id":"basic","name":"稜翼の双角突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"双角裂き","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.35,"weight":39,"mp":2,"cooldown":1},
  ],
  map4_ridge_olarn: [
    {"id":"basic","name":"雷打鎚","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"雷嶺の盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map4_ridge_olarn"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_ridge_throm: [
    {"id":"basic","name":"雷稜の大鎚","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":70,"mp":0,"cooldown":0},
    {"id":"signature","name":"雷鎚落とし","kind":"charge","type":"physical","element":"thunder","targets":1,"power":1.82,"weight":30,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2},"selector":"lowestHpRatio"},
  ],
  map4_ridge_zaig: [
    {"id":"basic","name":"雷角突き","kind":"attack","type":"physical","element":"pierce","power":0.9,"weight":40,"mp":0,"cooldown":0,"targets":2},
    {"id":"setup","name":"雷角の帯電","kind":"attack","type":"magic","element":"thunder","power":0.6,"weight":30,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"paralysis","rate":0.5,"turns":3}],"when":{"targetLacks":"paralysis"}},
    {"id":"follow","name":"雷角の震天","kind":"attack","type":"physical","element":"pierce","power":1.1,"weight":20,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["paralysis"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["paralysis"],"multiplier":1.5}}},
    {"id":"sweep","name":"雷角放電","kind":"attack","type":"magic","element":"thunder","power":0.7,"weight":10,"mp":5,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map4_spring_lumi: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":53,"mp":0,"cooldown":0},
    {"id":"signature","name":"星花の露","kind":"heal","type":"magic","targets":"otherEnemy","weight":30,"mp":3,"cooldown":2,"rate":0.2,"selector":"lowestHpRatio","when":{"targetHpAtMost":60},"maxUses":2},
    {"id":"defend","name":"光弾の波","kind":"attack","type":"magic","element":"light","targets":2,"power":0.52,"weight":17,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map3_trench_reference_mola: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"星泉晶の加護","kind":"buff","type":"magic","targets":"otherEnemy","stat":"res","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"res","minOtherEnemies":1,"excludeEnemyIds":["map3_trench_reference_mola"]}},
  ],
  eq3_star_fairy: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"星の雫","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  map4_spring_aster: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","power":0.944,"weight":40,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"staff","name":"星杖打ち","element":"blunt","power":0.65,"targets":1}},
    {"id":"focus","name":"星泉の輝き","kind":"buff","type":"magic","weight":25,"mp":4,"cooldown":3,"targets":"self","stat":"mag","rate":0.3,"turns":3,"when":{"unbuffedStat":"mag"}},
    {"id":"heal","name":"星泉の再生","kind":"heal","type":"magic","weight":20,"mp":7,"cooldown":3,"maxUses":2,"targets":"self","rate":0.18,"when":{"selfHpAtMost":50,"targetHpAtMost":50}},
    {"id":"rain","name":"星泉の光雨","kind":"attack","type":"magic","element":"light","power":0.85,"weight":15,"mp":5,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map4_sky_aurion: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"天獣の祝福","kind":"buff","type":"physical","targets":"otherEnemy","stat":"str","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"str","minOtherEnemies":1,"excludeEnemyIds":["map4_sky_aurion"]}},
  ],
  map4_sky_draen: [
    {"id":"basic","name":"風刃","kind":"attack","type":"magic","element":"wind","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"天竜の雷息","kind":"attack","type":"magic","element":"thunder","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_sky_solfer: [
    {"id":"basic","name":"日の爪","kind":"attack","type":"physical","element":"light","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"日輪の一閃","kind":"attack","type":"physical","element":"light","targets":1,"power":1.4,"weight":37,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
  ],
  map4_canopy_orion: [
    {"id":"basic","name":"星門槌","kind":"attack","type":"physical","element":"blunt","power":0.944,"weight":45,"mp":0,"cooldown":0,"targets":2},
    {"id":"barrier","name":"星門の障壁","kind":"barrier","type":"magic","weight":35,"mp":5,"cooldown":3,"maxUses":2,"targets":"self","rate":0.12,"turns":3,"when":{"unbuffedStat":"barrier"}},
    {"id":"sweep","name":"星門の反撃","kind":"attack","type":"physical","element":"slash","power":0.85,"weight":20,"mp":3,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map4_canopy_caeloth: [
    {"id":"basic","name":"天蓋の光弾","kind":"attack","type":"magic","element":"light","power":0.85,"weight":40,"mp":0,"cooldown":0,"targets":3,"silenceFallback":{"id":"staff","name":"天蓋杖打ち","element":"blunt","power":0.65,"targets":1},"phaseThresholds":[60],"phaseVariants":{"1":{"element":"wind","name":"天蓋の風弾"}}},
    {"id":"sweep","name":"光翼の拡散","kind":"attack","type":"magic","element":"light","power":0.7,"weight":25,"mp":4,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2},"phaseVariants":{"1":{"element":"wind","name":"風翼の拡散"}}},
    {"id":"thunder","name":"星界の雷","kind":"attack","type":"magic","element":"thunder","power":1,"weight":20,"mp":4,"cooldown":1,"targets":2},
    {"id":"signature","name":"天蓋の星嵐","kind":"charge","type":"magic","element":"wind","power":1.056,"weight":15,"mp":7,"cooldown":3,"targets":"all","when":{"fromRound":2,"minPhase":1},"showTarget":true},
  ],
  map4_den_rhodra: [
    {"id":"basic","name":"原竜の裂爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.04,"weight":65,"mp":0,"cooldown":0},
    {"id":"signature","name":"原岩の裂尾","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.2,"weight":35,"mp":3,"cooldown":2,"ailments":[{"id":"bleed","rate":0.45}]},
  ],
  map4_den_ohrun: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":50,"mp":0,"cooldown":0},
    {"id":"signature","name":"暗竜の咆哮","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":30,"mp":2,"cooldown":1,"when":{"targetLacks":"fear"},"ailments":[{"id":"fear","rate":0.4}]},
    {"id":"spellFan","name":"闇弾の拡散","kind":"attack","type":"magic","element":"dark","targets":3,"power":0.57,"weight":20,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_frost_dragon: [
    {"id":"basic","name":"氷弾","kind":"attack","type":"magic","element":"ice","targets":1,"power":1,"weight":52,"mp":0,"cooldown":0},
    {"id":"signature","name":"白霜の竜息","kind":"charge","type":"magic","element":"ice","targets":"all","power":0.8,"weight":29,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},
    {"id":"spellFan","name":"氷弾の拡散","kind":"attack","type":"magic","element":"ice","targets":3,"power":0.57,"weight":19,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_den_rugath: [
    {"id":"basic","name":"原窟巻き返し","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"古竜の裂翼","kind":"attack","type":"physical","element":"slash","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map4_den_baruk: [
    {"id":"basic","name":"灰竜の爪","kind":"attack","type":"physical","element":"slash","power":0.623,"weight":40,"mp":0,"cooldown":0,"targets":"all"},
    {"id":"setup","name":"灰竜の火息","kind":"attack","type":"magic","element":"fire","power":0.65,"weight":30,"mp":4,"cooldown":2,"targets":3,"ailments":[{"id":"burn","rate":0.65,"turns":3}],"when":{"targetLacks":"burn"}},
    {"id":"follow","name":"焦痕を裂く爪","kind":"attack","type":"physical","element":"slash","power":1.1,"weight":20,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["burn"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["burn"],"multiplier":1.5}}},
    {"id":"sweep","name":"灰竜の尾","kind":"attack","type":"physical","element":"blunt","power":0.66,"weight":10,"mp":3,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map4_den_ryuzan: [
    {"id":"basic","name":"原鱗の牙","kind":"attack","type":"physical","element":"pierce","power":0.9,"weight":40,"mp":0,"cooldown":0,"targets":2,"phaseThresholds":[50],"phaseVariants":{"1":{"element":"thunder","name":"原鱗の雷牙","power":0.75,"type":"magic","magic":true,"silenceFallback":{"id":"fang","name":"原鱗の牙","element":"pierce","power":0.9,"targets":2}}}},
    {"id":"sweep","name":"原竜の尾","kind":"attack","type":"physical","element":"blunt","power":0.75,"weight":25,"mp":4,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"fire","name":"原竜の火息","kind":"attack","type":"magic","element":"fire","power":0.75,"weight":20,"mp":4,"cooldown":1,"targets":3,"ailments":[{"id":"burn","rate":0.35,"turns":3}]},
    {"id":"signature","name":"原竜の天変","kind":"charge","type":"magic","element":"thunder","power":1.056,"weight":15,"mp":8,"cooldown":3,"targets":"all","when":{"fromRound":2,"minPhase":1},"showTarget":true,"priority":1,"priorityOnce":true},
  ],
  map4_bounty_kaized: [
    {"id":"basic","name":"炉喰いの頭突き","kind":"attack","type":"physical","element":"blunt","power":1.04,"weight":45,"mp":0,"cooldown":0,"targets":1},
    {"id":"heavy","name":"炉喰いの重撃","kind":"attack","type":"physical","element":"blunt","power":1.42,"weight":25,"mp":2,"cooldown":1,"targets":1},
    {"id":"heat","name":"炉喰いの熱気","kind":"buff","type":"physical","weight":15,"mp":3,"cooldown":3,"targets":"self","stat":"str","rate":0.3,"turns":3,"when":{"unbuffedStat":"str"}},
    {"id":"signature","name":"炉喰いの大炎","kind":"charge","type":"magic","element":"fire","power":0.8,"weight":15,"mp":4,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
};
