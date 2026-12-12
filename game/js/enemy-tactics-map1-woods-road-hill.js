// MAP1第2弾（03・04・06）。#526通常/季節、#522賞金首。世代1の草原・井戸には触れない。
export const enemyTacticsSitesV2 = {
  "map1_woods": [
    "slime",
    "nut_squirrel",
    "poison_cap",
    "prank_pixie",
    "m01_001",
    "map1_phalena",
    "glowmoss_sprite",
    "mushroom_soldier",
    "eq3_lantern_fairy",
    "map1_bounty_almiraj"
  ],
  "map1_old_road": [
    "cave_rat",
    "wolf_pup",
    "map1_aper",
    "map1_kobold",
    "eq3_shadow_scout",
    "goblin",
    "m01_002"
  ],
  "map1_hill": [
    "nut_squirrel",
    "poison_cap",
    "prank_pixie",
    "m01_006",
    "map1_lepus",
    "map1_florula",
    "glowmoss_sprite",
    "mushroom_soldier",
    "eq3_sun_bloom",
    "map1_bounty_oberon"
  ]
};
export const enemyTacticsActionsV2 = {
  poison_cap: [
    {"id":"basic","name":"胞子ぶつけ","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.82,"weight":66,"mp":0,"cooldown":0},
    {"id":"spores","name":"毒胞子","kind":"attack","type":"magic","element":"earth","targets":2,"power":0.49,"weight":34,"mp":2,"cooldown":1,"ailments":[{"id":"poison","rate":0.3}],"when":{"minPlayerTargets":2}},
  ],
  prank_pixie: [
    {"id":"basic","name":"そよ風弾","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.83,"weight":65,"mp":0,"cooldown":0},
    {"id":"trick","name":"いたずらの風","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.57,"weight":35,"mp":3,"cooldown":2,"ailments":[{"id":"confusion","rate":0.25}],"when":{"targetLacks":"confusion"}},
  ],
  map1_phalena: [
    {"id":"basic","name":"風の鱗粉","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.49,"weight":100,"mp":0,"cooldown":0},
  ],
  glowmoss_sprite: [
    {"id":"basic","name":"苔明かり","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":64,"mp":0,"cooldown":0},
    {"id":"heal","name":"癒やしの光","kind":"heal","type":"magic","element":"light","targets":"otherEnemy","weight":36,"mp":3,"cooldown":2,"selector":"lowestHpRatio","when":{"targetHpAtMost":60},"effect":{"maxHpRate":0.2},"maxUses":2},
  ],
  mushroom_soldier: [
    {"id":"basic","name":"傘たたき","kind":"attack","type":"physical","element":"blunt","targets":1,"power":0.89,"weight":68,"mp":0,"cooldown":0},
    {"id":"sleep","name":"眠り胞子","kind":"attack","type":"magic","element":"earth","targets":1,"power":0.5,"weight":32,"mp":2,"cooldown":2,"ailments":[{"id":"sleep","rate":0.25}],"when":{"targetLacks":"sleep"}},
  ],
  eq3_lantern_fairy: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":71,"mp":0,"cooldown":0},
    {"id":"signature","name":"灯花の守り","kind":"buff","type":"magic","targets":"otherEnemy","stat":"res","rate":0.22,"turns":3,"weight":29,"mp":3,"cooldown":3,"when":{"targetNotBuffed":"res","minOtherEnemies":1,"excludeEnemyIds":["eq3_lantern_fairy"]}},
  ],
  wolf_pup: [
    {"id":"basic","name":"爪裂き","kind":"attack","type":"physical","element":"slash","targets":1,"power":0.94,"weight":64,"mp":0,"cooldown":0},
    {"id":"fang","name":"牙の一撃","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.1,"weight":36,"mp":2,"cooldown":1,"ailments":[{"id":"bleed","rate":0.3}],"when":{"targetLacks":"bleed"}},
  ],
  map1_aper: [
    {"id":"basic","name":"腕振り","kind":"attack","type":"physical","element":"blunt","targets":"all","power":0.44,"weight":100,"mp":0,"cooldown":0},
  ],
  map1_kobold: [
    {"id":"basic","name":"小槍突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":0.95,"weight":70,"mp":0,"cooldown":0},
    {"id":"lunge","name":"連携突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.18,"weight":30,"mp":2,"cooldown":1,"when":{"minOtherEnemies":1}},
  ],
  eq3_shadow_scout: [
    {"id":"basic","name":"突き","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1,"weight":63,"mp":0,"cooldown":0},
    {"id":"signature","name":"影縫いの矢","kind":"attack","type":"physical","element":"pierce","targets":1,"power":1.4,"weight":37,"mp":3,"cooldown":1,"selector":"lowestHpRatio","when":{"targetHpAtMost":50}},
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
  m01_006: [
    {"id":"basic","name":"月風","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.85,"weight":52,"mp":0,"cooldown":0},
    {"id":"arc","name":"月輪の風","kind":"attack","type":"magic","element":"wind","targets":2,"power":0.55,"weight":15,"mp":2,"cooldown":1,"when":{"minPlayerTargets":2}},
    {"id":"heal","name":"月のしずく","kind":"heal","type":"magic","element":"light","targets":"otherEnemy","weight":33,"mp":3,"cooldown":3,"selector":"lowestHpRatio","when":{"targetHpAtMost":50},"effect":{"maxHpRate":0.22},"maxUses":1},
  ],
  map1_florula: [
    {"id":"basic","name":"種弾","kind":"attack","type":"magic","element":"earth","targets":1,"power":0.95,"weight":100,"mp":0,"cooldown":0},
  ],
  eq3_sun_bloom: [
    {"id":"basic","name":"光弾","kind":"attack","type":"magic","element":"light","targets":1,"power":0.82,"weight":60,"mp":0,"cooldown":0},
    {"id":"signature","name":"陽花の癒し","kind":"heal","type":"magic","targets":"otherEnemy","weight":40,"mp":3,"cooldown":3,"rate":0.25,"selector":"lowestHpRatio","when":{"targetHpAtMost":40},"maxUses":1},
  ],
  map1_bounty_oberon: [
    {"id":"basic","name":"花風","kind":"attack","type":"magic","element":"wind","targets":1,"power":0.88,"weight":45,"mp":0,"cooldown":0},
    {"id":"wind","name":"花園の旋風","kind":"attack","type":"magic","element":"wind","targets":3,"power":0.43,"weight":20,"mp":4,"cooldown":2,"when":{"minPlayerTargets":2}},
    {"id":"heal","name":"花の祝福","kind":"heal","type":"magic","element":"light","targets":"otherEnemy","weight":35,"mp":4,"cooldown":2,"when":{"targetHpAtMost":55},"rate":0.24,"maxUses":2},
  ],
};
