// Generated from the V2 candidate + status-stones.json + stone-revision.json. Do not edit values independently.
export const MAGIC_STONE_MASTER = {
  "version": 2,
  "group_map": {
    "blade": {
      "name": "刀剣系",
      "weapons": [
        "sword",
        "greatsword",
        "katana",
        "dagger"
      ]
    },
    "assault": {
      "name": "強襲系",
      "weapons": [
        "axe",
        "hammer",
        "fist"
      ]
    },
    "reach": {
      "name": "間合い系",
      "weapons": [
        "spear",
        "scythe",
        "whip"
      ]
    },
    "ranged": {
      "name": "射撃系",
      "weapons": [
        "bow",
        "gun"
      ]
    },
    "focus": {
      "name": "術具系",
      "weapons": [
        "staff",
        "tome",
        "instrument",
        "fan"
      ]
    }
  },
  "ranks": [
    {
      "id": "low",
      "name": "下級",
      "cost": 1,
      "min_star": 1
    },
    {
      "id": "mid",
      "name": "中級",
      "cost": 2,
      "min_star": 5
    },
    {
      "id": "high",
      "name": "上級",
      "cost": 3,
      "min_star": 9
    }
  ],
  "capacity": [
    {
      "min_level": 1,
      "capacity": 1
    },
    {
      "min_level": 20,
      "capacity": 2
    },
    {
      "min_level": 40,
      "capacity": 3
    },
    {
      "min_level": 80,
      "capacity": 4
    },
    {
      "min_level": 120,
      "capacity": 5
    }
  ],
  "effects": [
    {
      "id": "elem_fire",
      "name": "炎",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "fire",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_ice",
      "name": "氷",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "ice",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_wind",
      "name": "風",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "wind",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_earth",
      "name": "土",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "earth",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_thunder",
      "name": "雷",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "thunder",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_water",
      "name": "水",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "water",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_light",
      "name": "光",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "light",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "elem_dark",
      "name": "闇",
      "category": "魔法属性",
      "effect": "武器由来属性の変換割合",
      "values": [
        20,
        40,
        60
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "dark",
      "fixed_physical": [
        13,
        27,
        40
      ],
      "fixed_magic_bonus": [
        5,
        11,
        17
      ],
      "exclusive": "element",
      "note": "固定物理の変換率は別列。固定魔法は一致属性成分強化。1攻撃で変換と一致魔法強化を重複させない。"
    },
    {
      "id": "phys_slash",
      "name": "斬撃",
      "category": "物理属性強化",
      "effect": "一致属性成分ダメージ加算",
      "values": [
        5,
        11,
        17
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "target": "slash",
      "damage_additive": true
    },
    {
      "id": "phys_pierce",
      "name": "刺突",
      "category": "物理属性強化",
      "effect": "一致属性成分ダメージ加算",
      "values": [
        5,
        11,
        17
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "target": "pierce",
      "damage_additive": true
    },
    {
      "id": "phys_blunt",
      "name": "打撃",
      "category": "物理属性強化",
      "effect": "一致属性成分ダメージ加算",
      "values": [
        5,
        11,
        17
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "target": "blunt",
      "damage_additive": true
    },
    {
      "id": "race_amorphous",
      "name": "不定形狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "amorphous",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_beast",
      "name": "獣狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "beast",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_humanoid",
      "name": "人型狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "humanoid",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_bird",
      "name": "鳥狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "bird",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_insect",
      "name": "虫狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "insect",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_spirit",
      "name": "精霊狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "spirit",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_plant",
      "name": "植物狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "plant",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_undead",
      "name": "アンデッド狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "undead",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_golem",
      "name": "ゴーレム狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "golem",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_ghost",
      "name": "幽霊狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "ghost",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_giant",
      "name": "巨人狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "giant",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_aquatic",
      "name": "水棲狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "aquatic",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_demon",
      "name": "悪魔狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "demon",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_machine",
      "name": "機械狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "machine",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_fairy",
      "name": "妖精狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "fairy",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_dragon",
      "name": "竜狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "dragon",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_aberration",
      "name": "異形狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "aberration",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "race_divine_beast",
      "name": "神獣狩り",
      "category": "種族特効",
      "effect": "対象種族への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "divine_beast",
      "unlock_rule": "対象種族の図鑑登録または購入済み生息情報への掲載",
      "exclusive": "race",
      "damage_additive": true
    },
    {
      "id": "proc_poison",
      "name": "毒",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        35,
        60,
        90
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "poison",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_burn",
      "name": "火傷",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        30,
        55,
        80
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "burn",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_bleed",
      "name": "出血",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        35,
        60,
        90
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "bleed",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_bind",
      "name": "束縛",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        40,
        65,
        90
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "bind",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_blind",
      "name": "暗闇",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        25,
        45,
        70
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "blind",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_toxic",
      "name": "猛毒",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        20,
        40,
        65
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": true,
      "target": "toxic",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_weaken",
      "name": "魔力漏出",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        40,
        65,
        90
      ],
      "unit": "%",
      "unlock_star": 2,
      "group_specific": true,
      "target": "weaken",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_fear",
      "name": "恐怖",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        15,
        30,
        50
      ],
      "unit": "%",
      "unlock_star": 4,
      "group_specific": true,
      "target": "fear",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_silence",
      "name": "沈黙",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        25,
        45,
        70
      ],
      "unit": "%",
      "unlock_star": 2,
      "group_specific": true,
      "target": "silence",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_seal",
      "name": "封印",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        25,
        45,
        70
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": true,
      "target": "seal",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_sleep",
      "name": "睡眠",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        20,
        35,
        55
      ],
      "unit": "%",
      "unlock_star": 2,
      "group_specific": true,
      "target": "sleep",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_freeze",
      "name": "凍結",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        20,
        35,
        55
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": true,
      "target": "freeze",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_paralysis",
      "name": "麻痺",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        12,
        25,
        40
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": true,
      "target": "paralysis",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_stun",
      "name": "スタン",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        20,
        35,
        50
      ],
      "unit": "%",
      "unlock_star": 2,
      "group_specific": true,
      "target": "stun",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_confusion",
      "name": "混乱",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        15,
        30,
        50
      ],
      "unit": "%",
      "unlock_star": 4,
      "group_specific": true,
      "target": "confusion",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_charm",
      "name": "魅了",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        10,
        20,
        35
      ],
      "unit": "%",
      "unlock_star": 5,
      "group_specific": true,
      "target": "charm",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_taunt",
      "name": "挑発",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        35,
        60,
        90
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": true,
      "target": "taunt",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_curse",
      "name": "呪い",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        35,
        60,
        85
      ],
      "unit": "%",
      "unlock_star": 4,
      "group_specific": true,
      "target": "curse",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "proc_doom",
      "name": "死の宣告",
      "category": "状態異常付与",
      "effect": "追加付与基礎率（個別調整済み、耐性・ボス補正前）",
      "values": [
        10,
        20,
        35
      ],
      "unit": "%",
      "unlock_star": 5,
      "group_specific": true,
      "target": "doom",
      "exclusive": "proc",
      "note": "正答時の自発直接攻撃、主対象・1行動1回。"
    },
    {
      "id": "pursuit_dot",
      "name": "蝕傷",
      "category": "状態異常戦術",
      "effect": "対象状態が行動開始時にある敵への直接ダメージ加算",
      "values": [
        6,
        13,
        21
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "targets": [
        "poison",
        "toxic",
        "burn",
        "bleed"
      ],
      "exclusive": "pursuit",
      "damage_additive": true
    },
    {
      "id": "pursuit_lock",
      "name": "封動",
      "category": "状態異常戦術",
      "effect": "行動開始時に対象の拘束中、または前巡以降に拘束付与に成功した敵への直接ダメージ加算",
      "values": [
        8,
        17,
        27
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "targets": [
        "sleep",
        "paralysis",
        "freeze",
        "stun"
      ],
      "exclusive": "pursuit",
      "damage_additive": true
    },
    {
      "id": "pursuit_limit",
      "name": "妨害",
      "category": "状態異常戦術",
      "effect": "対象状態が行動開始時にある敵への直接ダメージ加算",
      "values": [
        6,
        13,
        21
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "targets": [
        "bind",
        "fear",
        "silence",
        "seal",
        "blind",
        "confusion",
        "charm"
      ],
      "exclusive": "pursuit",
      "damage_additive": true
    },
    {
      "id": "pursuit_weak",
      "name": "衰弱",
      "category": "状態異常戦術",
      "effect": "対象状態が行動開始時にある敵への直接ダメージ加算",
      "values": [
        6,
        13,
        21
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "targets": [
        "curse",
        "weaken"
      ],
      "exclusive": "pursuit",
      "damage_additive": true
    },
    {
      "id": "status_rate",
      "name": "呪術",
      "category": "状態異常戦術",
      "effect": "技能固有の基礎状態異常付与率への相対加算",
      "values": [
        6,
        13,
        21
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "note": "挑発・呪い・石化・死の宣告・能力ダウン・魔石の追加付与は対象外。"
    },
    {
      "id": "dot_power",
      "name": "侵蝕",
      "category": "状態異常戦術",
      "effect": "本人が付与したDOTの威力加算",
      "values": [
        7,
        15,
        24
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "note": "自身の技能・魔石由来。既存の同時DOT上限を維持。"
    },
    {
      "id": "atk_normal",
      "name": "猛撃",
      "category": "攻撃戦術",
      "effect": "通常攻撃の直接ダメージ加算",
      "values": [
        5,
        11,
        18
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "damage_additive": true
    },
    {
      "id": "atk_weapon_skill",
      "name": "武技",
      "category": "攻撃戦術",
      "effect": "武器依存攻撃スキルの直接ダメージ加算",
      "values": [
        4,
        9,
        14
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "damage_additive": true
    },
    {
      "id": "atk_magic",
      "name": "魔術",
      "category": "攻撃戦術",
      "effect": "武器非依存の攻撃魔法の直接ダメージ加算",
      "values": [
        3,
        7,
        12
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false,
      "damage_additive": true
    },
    {
      "id": "atk_weak",
      "name": "弱点",
      "category": "攻撃戦術",
      "effect": "弱点判定された属性成分への直接ダメージ加算",
      "values": [
        5,
        11,
        18
      ],
      "unit": "%",
      "unlock_star": 3,
      "group_specific": false,
      "damage_additive": true
    },
    {
      "id": "atk_def_pierce",
      "name": "破甲",
      "category": "攻撃戦術",
      "effect": "物理成分の防御無視率へのポイント加算",
      "values": [
        5,
        10,
        16
      ],
      "unit": "pt",
      "unlock_star": 3,
      "group_specific": false,
      "damage_additive": false
    },
    {
      "id": "atk_res_pierce",
      "name": "破魔",
      "category": "攻撃戦術",
      "effect": "魔法成分の魔法防御無視率へのポイント加算",
      "values": [
        5,
        10,
        16
      ],
      "unit": "pt",
      "unlock_star": 3,
      "group_specific": false,
      "damage_additive": false
    },
    {
      "id": "atk_crit",
      "name": "会心",
      "category": "攻撃戦術",
      "effect": "会心ダメージ倍率への加算",
      "values": [
        0.08,
        0.17,
        0.27
      ],
      "unit": "倍率",
      "unlock_star": 3,
      "group_specific": false,
      "damage_additive": false
    },
    {
      "id": "support_heal",
      "name": "治癒",
      "category": "回復・支援",
      "effect": "能動HP回復技能の回復量加算",
      "values": [
        5,
        11,
        18
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false
    },
    {
      "id": "support_buff",
      "name": "鼓舞",
      "category": "回復・支援",
      "effect": "味方対象の能動能力上昇バフの数値効果加算",
      "values": [
        4,
        9,
        14
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false
    },
    {
      "id": "support_shield",
      "name": "守護",
      "category": "回復・支援",
      "effect": "能動技能の吸収バリア量加算",
      "values": [
        5,
        11,
        18
      ],
      "unit": "%",
      "unlock_star": 1,
      "group_specific": false
    },
    {
      "id": "support_mp",
      "name": "節魔",
      "category": "回復・支援",
      "effect": "スキルMP節約率への加算（既存集計・上限・丸め維持）",
      "values": [
        5,
        11,
        18
      ],
      "unit": "pt",
      "unlock_star": 1,
      "group_specific": false
    },
    {
      "name": "照準",
      "id": "atk_hit",
      "values": [
        5,
        11,
        18
      ],
      "unit": "pt",
      "category": "攻撃戦術",
      "group_specific": false,
      "effect": "通常攻撃・武器依存・物理の直接攻撃の命中率加算",
      "unlock_star": 1,
      "note": "命中判定のある攻撃に適用。武器の命中上限まで。"
    }
  ],
  "rules": {
    "direct_damage_additive_cap": 0.35,
    "max_status_proc_per_action": 1,
    "max_per_effect_id": 1,
    "max_per_exclusive_group": 1,
    "mp_save_existing_cap": 0.5
  }
};
