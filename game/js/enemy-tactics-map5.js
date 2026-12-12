// MAP5全9地点・54種。設計 #520・#522・#524・#526。
export const enemyTacticsSitesV7 = {
  "map5_transport": [
    "map5_trans_orx",
    "map4_obsid_quarn",
    "map5_trans_mill",
    "eq3_fan_giant",
    "map5_trans_voltis",
    "map5_bounty_gearwulf"
  ],
  "map5_abandoned_foundry": [
    "map5_foundry_vulk",
    "map5_foundry_riol",
    "map4_melt_shara",
    "map5_foundry_castor",
    "map5_foundry_bastion"
  ],
  "map5_autonomous_district": [
    "map5_auto_trixel",
    "map5_auto_plating",
    "eq3_auto_ranger",
    "map5_auto_veklon",
    "map5_trans_voltis",
    "map5_bounty_voldrant"
  ],
  "map5_sealed_corridor": [
    "map1_castle_knight",
    "map5_seal_velgra",
    "map5_seal_shivra",
    "eq3_seal_ghost",
    "map5_seal_malvora",
    "map5_seal_gramus",
    "map5_bounty_asmod"
  ],
  "map5_alloy_vault": [
    "map4_melt_volk",
    "map5_alloy_bruk",
    "eq3_fan_giant",
    "map5_alloy_jargo",
    "map5_bounty_gearwulf"
  ],
  "map5_central_elevator": [
    "map5_trans_voltis",
    "map5_tower_taldor",
    "eq3_tower_falcon",
    "map5_tower_volkrax",
    "map5_tower_arkon",
    "map5_bounty_voldrant"
  ],
  "map5_corrosion_lab": [
    "map5_seal_shivra",
    "map5_lab_frith",
    "map5_lab_noedra",
    "eq3_lab_vine",
    "eq3_lab_moth",
    "map5_lab_zemorg",
    "map5_bounty_asmod"
  ],
  "map5_ancient_city_heart": [
    "map5_alloy_jargo",
    "map5_core_naxel",
    "eq3_core_spirit",
    "map5_core_vohld",
    "map5_core_zenith",
    "map5_core_vertig",
    "map5_core_lumegis"
  ],
  "map5_sector_zero": [
    "map5_null_rheza",
    "map5_null_eyris",
    "map4_future_berio",
    "eq3_sealed_dragon",
    "eq3_sealed_golem",
    "eq3_sealed_spirit",
    "map5_null_lyssa",
    "map5_null_zenrak",
    "eq3_sealed_moth",
    "eq3_sealed_tree",
    "map5_null_orthez",
    "map5_null_azravel",
    "map5_bounty_nullox"
  ]
};
export const enemyTacticsActionsV7 = {
  map5_trans_orx: [
    {"id":"basic","name":"搬送アーム","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"積載ハンマー","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.35,"weight":30,"mp":3,"cooldown":2},
    {"id":"cover","name":"搬送機の護り","kind":"cover","type":"physical","targets":"otherEnemy","weight":15,"mp":2,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map5_trans_orx"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map4_obsid_quarn: [
    {"id":"basic","name":"黒曜拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"黒曜盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":37,"mp":1,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map4_obsid_quarn"],"uncoveredTarget":true},"effect":{"intercepts":1}},
  ],
  map5_trans_mill: [
    {"id":"basic","name":"軌条の切断","kind":"attack","type":"physical","element":"slash","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"旋削刃","kind":"attack","type":"physical","element":"slash","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_fan_giant: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"風圧の腕","kind":"attack","type":"magic","element":"wind","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_trans_voltis: [
    {"id":"basic","name":"運搬器の突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"搬送レール射撃","kind":"attack","type":"physical","element":"thunder","targets":1,"power":1.25,"weight":28,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":70}},
    {"id":"suppress","name":"牽制射","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.56,"weight":17,"mp":2,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map5_bounty_gearwulf: [
    {"id":"basic","name":"歯輪の切刃","kind":"attack","type":"physical","element":"slash","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"signature","name":"歯輪の大切断","kind":"attack","type":"physical","element":"slash","power":1.45,"weight":35,"mp":4,"cooldown":2,"targets":1,"selector":"lowestHpRatio","displayHits":2},
    {"id":"accelerate","name":"歯輪加速","kind":"buff","type":"physical","weight":15,"mp":3,"cooldown":3,"targets":"self","stat":"spd","rate":0.3,"turns":3,"when":{"unbuffedStat":"spd"}},
  ],
  map5_foundry_vulk: [
    {"id":"basic","name":"加熱器の爪","kind":"attack","type":"physical","element":"slash","targets":2,"power":0.6,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"熱間切断","kind":"attack","type":"physical","element":"fire","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_foundry_riol: [
    {"id":"basic","name":"凝金の体当たり","kind":"attack","type":"physical","element":"fire","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"熔液飛沫","kind":"attack","type":"physical","element":"fire","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"burn","rate":0.6}],"when":{"targetLacks":"burn"}},
  ],
  map4_melt_shara: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"熔光輪","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_foundry_castor: [
    {"id":"basic","name":"母型プレス","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"鋳型シールド","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map5_foundry_castor"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_foundry_bastion: [
    {"id":"basic","name":"炉心の臂鎚","kind":"attack","type":"physical","element":"blunt","power":0.817,"weight":45,"mp":0,"cooldown":0,"targets":2},
    {"id":"output","name":"炉心出力上昇","kind":"resource","type":"physical","weight":35,"mp":3,"cooldown":1,"targets":"self","resourceDelta":1,"when":{"outputBelow":2}},
    {"id":"sweep","name":"炉心の横薙ぎ","kind":"attack","type":"physical","element":"slash","power":0.588,"weight":20,"mp":3,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"signature","name":"炉心暴走","kind":"charge","type":"magic","element":"fire","power":1.056,"weight":0,"mp":7,"cooldown":3,"targets":"all","outputCost":2,"when":{"outputAtLeast":2,"fromRound":2},"showTarget":true,"priority":1},
  ],
  map5_auto_trixel: [
    {"id":"basic","name":"自律精密突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"自律精密射撃","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.4,"weight":37,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
  ],
  map5_auto_plating: [
    {"id":"basic","name":"合板の拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"装甲介入","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map5_auto_plating"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  eq3_auto_ranger: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"貫通矢","kind":"attack","type":"physical","element":"thunder","targets":1,"power":1.25,"weight":28,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":70}},
    {"id":"suppress","name":"牽制射","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.56,"weight":17,"mp":2,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map5_auto_veklon: [
    {"id":"basic","name":"整流槍","kind":"attack","type":"physical","element":"thunder","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"攻撃同期","kind":"buff","type":"physical","targets":"otherEnemy","stat":"str","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"str","minOtherEnemies":1,"excludeEnemyIds":["map5_auto_veklon"]}},
  ],
  map5_bounty_voldrant: [
    {"id":"basic","name":"自律核の槍","kind":"attack","type":"physical","element":"pierce","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"guard","name":"自律核の防護","kind":"buff","type":"physical","weight":20,"mp":4,"cooldown":3,"targets":"self","stat":"res","rate":0.35,"turns":3,"when":{"unbuffedStat":"res"}},
    {"id":"signature","name":"自律王の電磁砲","kind":"attack","type":"magic","element":"thunder","power":1.05,"weight":30,"mp":5,"cooldown":2,"targets":2,"ailments":[{"id":"paralysis","rate":0.3,"turns":3}]},
  ],
  map1_castle_knight: [
    {"id":"basic","name":"荊冠斬り","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":50,"mp":0,"cooldown":0},
    {"id":"cover","name":"黒騎士の護り","kind":"cover","type":"physical","targets":"otherEnemy","weight":34,"mp":2,"cooldown":1,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["m04_007","map1_castle_knight"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"sweep","name":"黒盾薙ぎ","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.51,"weight":16,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_seal_velgra: [
    {"id":"basic","name":"封路剣","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"封印裂き","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.62}],"when":{"targetLacks":"bleed"}},
  ],
  map5_seal_shivra: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":52,"mp":0,"cooldown":0},
    {"id":"signature","name":"侵蝕の封印","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":35,"mp":2,"cooldown":1,"ailments":[{"id":"seal","rate":0.38}],"when":{"targetLacks":"seal"}},
    {"id":"disrupt","name":"侵蝕の封印・拡散","kind":"attack","type":"magic","element":"dark","targets":2,"power":0.42,"weight":13,"mp":3,"cooldown":3,"ailments":[{"id":"seal","rate":0.2}],"when":{"minPlayerTargets":2}},
  ],
  eq3_seal_ghost: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"封灯の印","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"silence","rate":0.4}],"when":{"targetLacks":"silence"}},
  ],
  map5_seal_malvora: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":49,"mp":0,"cooldown":0},
    {"id":"signature","name":"冥界の烙印","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"curse","rate":0.3}],"when":{"targetLacks":"curse"},"maxUses":1},
    {"id":"spellFan","name":"闇弾の拡散","kind":"attack","type":"magic","element":"dark","targets":3,"power":0.57,"weight":18,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_seal_gramus: [
    {"id":"basic","name":"封門の大刃","kind":"attack","type":"physical","element":"slash","power":0.85,"weight":45,"mp":0,"cooldown":0,"targets":2},
    {"id":"seal","name":"封門の刻印","kind":"attack","type":"magic","element":"dark","power":0.6,"weight":35,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"seal","rate":0.65,"turns":3}],"when":{"targetLacks":"seal"}},
    {"id":"follow","name":"封門の断撃","kind":"attack","type":"physical","element":"blunt","power":1.1,"weight":20,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["seal"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["seal"],"multiplier":1.4}}},
  ],
  map5_bounty_asmod: [
    {"id":"basic","name":"侵蝕刃","kind":"attack","type":"physical","element":"slash","power":1,"weight":40,"mp":0,"cooldown":0,"targets":1},
    {"id":"setup","name":"侵蝕の断罪・前兆","kind":"attack","type":"physical","element":"slash","power":0.65,"weight":30,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"curse","rate":0.4,"turns":3}],"when":{"targetLacks":"curse"}},
    {"id":"signature","name":"侵蝕の断罪","kind":"attack","type":"physical","element":"slash","power":1,"weight":25,"mp":3,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["curse"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["curse"],"multiplier":1.55}}},
    {"id":"groupSetup","name":"牽制の斬撃","kind":"attack","type":"physical","element":"slash","power":0.54,"weight":5,"mp":2,"cooldown":2,"targets":2,"when":{"minPlayerTargets":2}},
  ],
  map4_melt_volk: [
    {"id":"basic","name":"鉱柱の一撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":65,"mp":0,"cooldown":0},
    {"id":"signature","name":"熔晶落とし","kind":"attack","type":"physical","element":"earth","targets":1,"power":1.3,"weight":35,"mp":3,"cooldown":2,"ailments":[{"id":"stun","rate":0.25}]},
  ],
  map5_alloy_bruk: [
    {"id":"basic","name":"仮面のすくい槍","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.04,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"合金巨鎚","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1.35,"weight":30,"mp":3,"cooldown":2},
    {"id":"forge","name":"合金工の力溜め","kind":"buff","type":"physical","targets":"self","weight":15,"mp":2,"cooldown":3,"selector":"self","when":{"unbuffedStat":"str"},"effect":{"stat":"str","rate":0.25,"duration":2}},
  ],
  map5_alloy_jargo: [
    {"id":"basic","name":"合金拳","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"合金壁","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map5_alloy_jargo"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  map5_tower_taldor: [
    {"id":"basic","name":"昇降柱の打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":56,"mp":0,"cooldown":0},
    {"id":"signature","name":"昇降支柱","kind":"cover","type":"physical","targets":"otherEnemy","weight":23,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["map5_tower_taldor"],"uncoveredTarget":true},"effect":{"intercepts":1}},
    {"id":"guardBash","name":"盾返し","kind":"attack","type":"physical","element":"blunt","targets":2,"power":0.62,"weight":21,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_tower_falcon: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":61,"mp":0,"cooldown":0},
    {"id":"signature","name":"昇風の翼","kind":"attack","type":"magic","element":"wind","targets":3,"power":0.64,"weight":39,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  map5_tower_volkrax: [
    {"id":"basic","name":"昇降針","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":55,"mp":0,"cooldown":0},
    {"id":"signature","name":"塔上の電磁射","kind":"attack","type":"physical","element":"thunder","targets":1,"power":1.25,"weight":28,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":70}},
    {"id":"suppress","name":"牽制射","kind":"attack","type":"physical","element":"pierce","targets":2,"power":0.56,"weight":17,"mp":2,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map5_tower_arkon: [
    {"id":"basic","name":"昇降塔の押槍","kind":"attack","type":"physical","element":"blunt","power":0.75,"weight":40,"mp":0,"cooldown":0,"targets":2},
    {"id":"gravity","name":"重力圧","kind":"attack","type":"magic","element":"earth","power":0.65,"weight":30,"mp":4,"cooldown":2,"targets":3,"when":{"minPlayerTargets":2},"targetDebuff":{"stat":"spd","rate":0.3,"turns":3,"chance":0.85}},
    {"id":"sweep","name":"昇降塔の掃討","kind":"attack","type":"physical","element":"slash","power":0.54,"weight":20,"mp":3,"cooldown":1,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"signature","name":"昇降機の重力波","kind":"charge","type":"magic","element":"thunder","power":1.056,"weight":10,"mp":6,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  map5_lab_frith: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"幻覚の漏出","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"confusion","rate":0.28}],"when":{"targetLacks":"confusion"}},
  ],
  map5_lab_noedra: [
    {"id":"basic","name":"試験体の触手","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"変異毒棘","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
  ],
  eq3_lab_vine: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"毒蔓棘","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
  ],
  eq3_lab_moth: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":52,"mp":0,"cooldown":0},
    {"id":"signature","name":"侵蝕鱗粉","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":35,"mp":2,"cooldown":1,"ailments":[{"id":"blind","rate":0.48}],"when":{"targetLacks":"blind"}},
    {"id":"disrupt","name":"侵蝕鱗粉・拡散","kind":"attack","type":"magic","element":"dark","targets":2,"power":0.42,"weight":13,"mp":3,"cooldown":3,"ailments":[{"id":"blind","rate":0.2}],"when":{"minPlayerTargets":2}},
  ],
  map5_lab_zemorg: [
    {"id":"basic","name":"黒膜の鉤爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":51,"mp":0,"cooldown":0},
    {"id":"setup","name":"侵蝕の裂爪・前兆","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.78,"weight":24,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.68}],"when":{"targetLacks":"poison"}},
    {"id":"signature","name":"侵蝕の裂爪","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":25,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHas":"poison","afterPlayerActionSinceStatus":"poison"},"conditionalPower":{"status":"poison","multiplier":1.55},"designNote":"付与後にプレイヤーが1手使えること。実被弾者で倍率を判定。"},
  ],
  map5_core_naxel: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"中枢修復","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  eq3_core_spirit: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"機核の共鳴","kind":"buff","type":"magic","targets":"otherEnemy","stat":"mag","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"mag","minOtherEnemies":1,"excludeEnemyIds":["eq3_core_spirit"]}},
  ],
  map5_core_vohld: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","targets":1,"power":1,"weight":50,"mp":0,"cooldown":0},
    {"id":"signature","name":"侵蝕パルス","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"weaken","rate":0.45}],"when":{"targetLacks":"weaken"}},
    {"id":"residue","name":"侵蝕パルス・残滓","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.65,"weight":17,"mp":3,"cooldown":2,"ailments":[{"id":"weaken","rate":0.4}],"when":{"targetLacks":"weaken"}},
  ],
  map5_core_zenith: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"都市核の同期","kind":"buff","type":"magic","targets":"otherEnemy","stat":"mag","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"mag","minOtherEnemies":1,"excludeEnemyIds":["map5_core_zenith"]}},
  ],
  map5_core_vertig: [
    {"id":"basic","name":"城核の穿針","kind":"attack","type":"physical","element":"blunt","power":0.944,"weight":35,"mp":0,"cooldown":0,"targets":2},
    {"id":"phys","name":"城核の物理防護","kind":"buff","type":"physical","weight":25,"mp":4,"cooldown":3,"targets":"self","stat":"def","rate":0.4,"turns":3,"when":{"unbuffedStat":"def"},"excludeBuff":"res"},
    {"id":"magic","name":"城核の術式防護","kind":"buff","type":"magic","weight":25,"mp":4,"cooldown":3,"targets":"self","stat":"res","rate":0.4,"turns":3,"when":{"unbuffedStat":"res"},"excludeBuff":"def"},
    {"id":"sweep","name":"城核の掃討","kind":"attack","type":"physical","element":"slash","power":0.85,"weight":15,"mp":3,"cooldown":1,"targets":3,"when":{"minPlayerTargets":2}},
  ],
  map5_core_lumegis: [
    {"id":"basic","name":"雷弾","kind":"attack","type":"magic","element":"thunder","power":0.875,"weight":40,"mp":0,"cooldown":0,"targets":2,"silenceFallback":{"id":"collision","name":"核の衝突","element":"blunt","power":0.65,"targets":1}},
    {"id":"drain","name":"魔力侵蝕","kind":"attack","type":"magic","element":"none","power":0.65,"weight":25,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"weaken","rate":0.6,"turns":3}],"when":{"targetLacks":"weaken"}},
    {"id":"sweep","name":"雷弾の拡散","kind":"attack","type":"magic","element":"thunder","power":0.75,"weight":20,"mp":5,"cooldown":1,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"signature","name":"都市核の崩壊波","kind":"charge","type":"magic","element":"none","power":1.056,"weight":15,"mp":9,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
  map5_null_rheza: [
    {"id":"basic","name":"零層の刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"禁断の裂刃","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.62}],"when":{"targetLacks":"bleed"}},
  ],
  map5_null_eyris: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"零界封縛","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"seal","rate":0.38}],"when":{"targetLacks":"seal"}},
  ],
  map4_future_berio: [
    {"id":"basic","name":"火弾","kind":"attack","type":"magic","element":"fire","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"封炎の大噴火","kind":"charge","type":"magic","element":"fire","targets":"all","power":0.8,"weight":25,"mp":4,"cooldown":3,"chargeGroup":"charge","release":"endOfNextRound","when":{"fromRound":2}},
    {"id":"spellFan","name":"火弾の拡散","kind":"attack","type":"magic","element":"fire","targets":3,"power":0.57,"weight":15,"mp":3,"cooldown":1,"when":{"minPlayerTargets":2}},
  ],
  eq3_sealed_dragon: [
    {"id":"basic","name":"斬撃","kind":"attack","type":"physical","element":"slash","targets":1,"power":1.04,"weight":64,"mp":0,"cooldown":0},
    {"id":"signature","name":"封炎の爪","kind":"charge","type":"physical","element":"fire","targets":1,"power":1.82,"weight":36,"mp":4,"cooldown":3,"chargeGroup":"charge","selector":"lowestHpRatio","release":"endOfNextRound","when":{"fromRound":2}},
  ],
  eq3_sealed_golem: [
    {"id":"basic","name":"打撃","kind":"attack","type":"physical","element":"blunt","targets":1,"power":1,"weight":67,"mp":0,"cooldown":0},
    {"id":"signature","name":"禁衛の巨盾","kind":"cover","type":"physical","targets":"otherEnemy","weight":33,"mp":1,"cooldown":2,"selector":"lowestHpRatio","when":{"excludeEnemyIds":["eq3_sealed_golem"],"uncoveredTarget":true,"targetHpAtMost":70},"effect":{"intercepts":1}},
  ],
  eq3_sealed_spirit: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":1,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"封晶の光","kind":"attack","type":"magic","element":"ice","targets":3,"power":0.57,"weight":29,"mp":3,"cooldown":2,"when":{"minPlayerTargets":2}},
  ],
  map5_null_lyssa: [
    {"id":"basic","name":"闇弾","kind":"attack","type":"magic","element":"dark","targets":1,"power":1,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"封魂の呪詛","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":40,"mp":2,"cooldown":1,"ailments":[{"id":"curse","rate":0.3}],"when":{"targetLacks":"curse"},"maxUses":1},
  ],
  map5_null_zenrak: [
    {"id":"basic","name":"零晶の歪曲","kind":"attack","type":"physical","element":"light","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"異光の穿孔","kind":"attack","type":"physical","element":"light","targets":1,"power":1.4,"weight":37,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
  ],
  eq3_sealed_moth: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":50,"mp":0,"cooldown":0},
    {"id":"signature","name":"禁翅の鱗粉","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.82,"weight":33,"mp":2,"cooldown":1,"ailments":[{"id":"paralysis","rate":0.38}],"when":{"targetLacks":"paralysis"}},
    {"id":"residue","name":"禁翅の鱗粉・残滓","kind":"attack","type":"magic","element":"dark","targets":1,"power":0.65,"weight":17,"mp":3,"cooldown":2,"ailments":[{"id":"paralysis","rate":0.4}],"when":{"targetLacks":"paralysis"}},
  ],
  eq3_sealed_tree: [
    {"id":"basic","name":"石弾","kind":"attack","type":"magic","element":"earth","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"古樹の再生","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  map5_null_orthez: [
    {"id":"basic","name":"封骸の黒腕","kind":"attack","type":"physical","element":"blunt","power":0.8,"weight":40,"mp":0,"cooldown":0,"targets":2},
    {"id":"setup","name":"封骸の裂傷","kind":"attack","type":"physical","element":"slash","power":0.65,"weight":30,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"bleed","rate":0.7,"turns":3}],"when":{"targetLacks":"bleed"}},
    {"id":"follow","name":"封骸の破壊拳","kind":"attack","type":"physical","element":"blunt","power":1.2,"weight":20,"mp":4,"cooldown":1,"targets":1,"selector":"lowestHpRatio","when":{"targetHasAny":["bleed"],"afterPlayerCommandSinceAilment":true},"effect":{"powerIfHitTargetHasAny":{"ailments":["bleed"],"multiplier":1.5}}},
    {"id":"sweep","name":"封骸の薙ぎ","kind":"attack","type":"physical","element":"slash","power":0.69,"weight":10,"mp":3,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
  ],
  map5_null_azravel: [
    {"id":"basic","name":"零界の魔弾","kind":"attack","type":"magic","element":"none","power":0.651,"weight":35,"mp":0,"cooldown":0,"targets":"all","silenceFallback":{"id":"fist","name":"零界の拳","element":"blunt","power":0.65,"targets":1},"phaseThresholds":[70,35]},
    {"id":"barrier","name":"零界の殻","kind":"barrier","type":"magic","weight":20,"mp":5,"cooldown":3,"maxUses":2,"targets":"self","rate":0.1,"turns":3,"when":{"unbuffedStat":"barrier","maxPhase":0}},
    {"id":"curse","name":"零界の刻印","kind":"attack","type":"magic","element":"dark","power":0.7,"weight":20,"mp":5,"cooldown":2,"targets":2,"ailments":[{"id":"curse","rate":0.55,"turns":3}],"when":{"targetLacks":"curse","minPhase":1}},
    {"id":"sweep","name":"虚無の波動","kind":"attack","type":"magic","element":"none","power":0.69,"weight":15,"mp":5,"cooldown":2,"targets":"all","when":{"minPlayerTargets":2}},
    {"id":"signature","name":"零界の終焉","kind":"charge","type":"magic","element":"dark","power":1.056,"weight":10,"mp":9,"cooldown":3,"targets":"all","when":{"fromRound":2,"minPhase":2},"showTarget":true,"priority":1,"priorityOnce":true},
  ],
  map5_bounty_nullox: [
    {"id":"basic","name":"魔弾","kind":"attack","type":"magic","element":"none","power":1,"weight":50,"mp":0,"cooldown":0,"targets":1},
    {"id":"drain","name":"零界の侵蝕","kind":"attack","type":"magic","element":"none","power":0.65,"weight":30,"mp":4,"cooldown":2,"targets":2,"ailments":[{"id":"weaken","rate":0.5,"turns":3}],"when":{"targetLacks":"weaken"}},
    {"id":"signature","name":"虚無の零衝","kind":"charge","type":"magic","element":"none","power":0.8,"weight":20,"mp":4,"cooldown":3,"targets":"all","when":{"fromRound":2},"showTarget":true},
  ],
};
