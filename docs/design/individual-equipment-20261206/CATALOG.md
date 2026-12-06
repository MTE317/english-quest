# 個別装備カタログ（設計案）

ID・★・持ち方・候補値・素材/ドロップ元を全件掲載。固定相性は抽選候補と別欄。汎用と保留分を含む全749件は [equipment.csv](results/equipment.csv)・[appearance.csv](results/appearance.csv)。数値は再抽選前の基礎値。

## 専用制作：公開MAP1〜5

| ID・名前 | ★・種別・持ち方 | 固有候補4種 | 固定効果 | 素材・入手先 |
|---|---|---|---|---|
| cr1_sword<br>小鬼狩りの剣 | 1 / sword / 1H | STR 2 / CRT 2 / TYPE_BONUS:humanoid 13 / WEAK_DMG 5 | なし | goblin_rare×1 / essence_humanoid_demon_1×1 |
| cr1_greatsword<br>毛皮巻きの大剣 | 1 / greatsword / 2H | STR 3 / DEF_PIERCE 5 / CRIT_DMG 6 / HP 10 | なし | wolf_pup_rare×1 / essence_beast_dragon_1×1 |
| cr1_katana<br>夜目の刀 | 1 / katana / 1H | DEX 2 / CRT 3 / CRIT_DMG 6 / FIRST_HIT 15 | なし | cave_bat_rare×1 / essence_humanoid_demon_1×1 |
| cr1_dagger<br>毒茸の短剣 | 1 / dagger / 1H | STATUS_ON_HIT:poison 8 / DOT_POWER 6 / SPD 2 / LUK 2 | なし | poison_cap_rare×1 / essence_life_1×1 |
| cr1_axe<br>蜘蛛断ちの斧 | 1 / axe / 1H | DEF_PIERCE 6 / STR 2 / CRIT_DMG 5 / TYPE_BONUS:insect 13 | なし | m01_001_rare×1 / essence_beast_dragon_1×1 |
| cr1_spear<br>牙突きの槍 | 1 / spear / 1H | STR 2 / EXTRA_HIT 3 / FIRST_HIT 15 / WEAK_DMG 5 | なし | wolf_pup_rare×1 / essence_beast_dragon_1×1 |
| cr1_bow<br>森番の弓 | 1 / bow / 2H | DEX 3 / WEAK_DMG 6 / CRT 2 / FIRST_HIT 15 | なし | nut_squirrel_rare×1 / essence_beast_dragon_1×1 |
| cr1_hammer<br>石打ちの鎚 | 1 / hammer / 1H | STATUS_ON_HIT:stun 8 / STR 2 / DEF_PIERCE 5 / CRIT_DMG 5 | なし | cave_rat_rare×1 / essence_beast_dragon_1×1 |
| cr1_fist<br>早足の拳 | 1 / fist / 2H | SPD 2 / EXTRA_HIT 3 / CRT 2 / LIFESTEAL 2 | なし | nut_squirrel_rare×1 / essence_beast_dragon_1×1 |
| cr1_staff<br>癒しゼリーの杖 | 1 / staff / 1H | HEAL_POWER 5 / MAG 2 / MP_SAVE 3 / STATUS_RES 5 | なし | slime_rare×1 / essence_life_1×1 |
| cr1_tome<br>紋章の魔導書 | 1 / tome / 2H | MAG 3 / MP_SAVE 3 / MP_ON_HIT 1 / WEAK_DMG 5 | なし | m01_002_rare×1 / essence_humanoid_demon_1×1 |
| cr1_instrument<br>妖精の笛 | 1 / instrument / 2H | PARTY_BUFF_POWER 4 / MAG 2 / SPD 2 / HEAL_POWER 5 | なし | prank_pixie_rare×1 / essence_spirit_1×1 |
| cr1_gun<br>寄せ集めの短銃 | 1 / gun / 1H | DEX 3 / FIRST_HIT 15 / WEAK_DMG 5 / DEF_PIERCE 5 | なし | m01_002_rare×1 / essence_humanoid_demon_1×1 |
| cr1_whip<br>粘糸の鞭 | 1 / whip / 1H | STATUS_ON_HIT:bind 8 / STATUS_RATE:bind 6 / VS_STATUS:bind 15 / DEX 2 | なし | slime_rare×1 / essence_life_1×1 |
| cr1_scythe<br>牙鎌 | 1 / scythe / 2H | STATUS_ON_HIT:bleed 8 / VS_STATUS:bleed 15 / LIFESTEAL 2 / STR 2 | なし | wolf_pup_rare×1 / essence_beast_dragon_1×1 |
| cr1_fan<br>月妖精の扇 | 1 / fan / 1H | PARTY_BUFF_POWER 4 / MAG 2 / SPD 2 / MP_SAVE 3 | なし | m01_006_rare×1 / essence_wind_1×1 |
| cr2_sword<br>骸断ちの剣 | 2 / sword / 1H | STR 4 / TYPE_BONUS:undead 14 / CRT 3 / WEAK_DMG 7 | なし | skeleton_rare×1 / essence_humanoid_demon_1×1 |
| cr3_sword<br>疾風の剣 | 3 / sword / 1H | SPD 6 / EXTRA_HIT 7 / STR 6 / FIRST_HIT 18 | なし | wind_spirit_rare×1 / essence_wind_1×1 |
| cr3_sword_summer<br>炎鱗の剣 | 3 / sword / 1H | STATUS_ON_HIT:burn 12 / STR 8 / CRT 5 / WEAK_DMG 12 | なし | fire_lizard_rare×1 / essence_fire_1×1 |
| cr2_greatsword_boss<br>大地の大剣 | 2 / greatsword / 2H | STR 5 / DEF_PIERCE 10 / CRIT_DMG 8 / HP 15 | なし | stone_giant_rare×1 / stone_giant_mat×2 / essence_earth_1×1 |
| cr3_greatsword<br>巨人殺しの大剣 | 3 / greatsword / 2H | STR 6 / TYPE_BONUS:giant 15 / DEF_PIERCE 10 / CRIT_DMG 9 | なし | canyon_wolf_rare×1 / essence_beast_dragon_1×1 |
| cr2_katana<br>透け羽の刀 | 2 / katana / 1H | CRT 3 / CRIT_DMG 7 / SPD 4 / FIRST_HIT 18 | なし | wisp_dragonfly_rare×1 / essence_wing_bug_1×1 |
| cr2_katana_winter<br>氷霊斬り | 2 / katana / 1H | VS_STATUS:freeze 18 / CRT 4 / CRIT_DMG 9 / STATUS_ON_HIT:freeze 12 | なし | ice_ghost_rare×1 / essence_ice_1×1 |
| cr2_dagger<br>蜘蛛牙の短剣 | 2 / dagger / 1H | STATUS_ON_HIT:toxic 10 / DOT_POWER 9 / SPD 4 / VS_STATUS:toxic 18 | なし | poison_spider_rare×1 / essence_wing_bug_1×1 |
| cr3_dagger<br>群れ狩りの短剣 | 3 / dagger / 1H | SPD 6 / CRT 4 / LUK 6 / EXTRA_HIT 7 | なし | canyon_wolf_rare×1 / essence_beast_dragon_1×1 |
| cr3_dagger_spring<br>春風の短剣 | 3 / dagger / 1H | STATUS_ON_HIT:bleed 12 / SPD 8 / EXTRA_HIT 8 / CRIT_DMG 12 | なし | pollen_bug_rare×1 / essence_wind_1×1 |
| cr2_axe<br>墓守の斧 | 2 / axe / 1H | DEF_PIERCE 8 / STR 4 / LIFESTEAL 3 / TYPE_BONUS:undead 14 | なし | bog_zombie_rare×1 / essence_beast_dragon_1×1 |
| cr3_axe<br>泥岩の戦斧 | 3 / axe / 2H | DEF_PIERCE 10 / STR 6 / CRIT_DMG 9 / HP 15 | なし | mud_slime_rare×1 / essence_beast_dragon_1×1 |
| cr3_spear<br>天翔ける槍 | 3 / spear / 1H | EXTRA_HIT 7 / FIRST_HIT 18 / STR 6 / WEAK_DMG 9 | なし | harpy_rare×1 / essence_wing_bug_1×1 |
| cr3_spear_boss<br>嵐の大槍 | 3 / spear / 2H | EXTRA_HIT 8 / STR 7 / CRT 5 / FIRST_HIT 18 | なし | storm_eagle_rare×1 / storm_eagle_mat×2 / essence_wind_1×1 |
| cr2_bow<br>野盗の長弓 | 2 / bow / 2H | WEAK_DMG 7 / CRT 3 / SPD 4 / FIRST_HIT 18 | なし | fort_bandit_rare×1 / essence_humanoid_demon_1×1 |
| cr3_bow_boss<br>嵐の瞳の弓 | 3 / bow / 2H | WEAK_DMG 11 / CRT 5 / CRIT_DMG 10 / SPD 7 | なし | storm_eagle_rare×1 / storm_eagle_mat×2 |
| cr2_hammer<br>石像砕き | 2 / hammer / 1H | STATUS_ON_HIT:stun 10 / TYPE_BONUS:golem 14 / STR 4 / DEF_PIERCE 8 | なし | stone_statue_rare×1 / essence_machine_1×1 |
| cr2_hammer_earth<br>泥打ちの鎚 | 2 / hammer / 1H | STATUS_ON_HIT:stun 10 / STR 4 / HP 15 / DEF_PIERCE 8 | なし | mud_slime_rare×1 / essence_earth_1×1 |
| cr3_hammer<br>封印の鎚 | 3 / hammer / 1H | STR 6 / STATUS_ON_HIT:stun 12 / CRIT_DMG 9 / VS_STATUS:stun 18 | なし | paper_golem_rare×1 / essence_machine_1×1 |
| cr2_fist<br>骨砕きの拳 | 2 / fist / 2H | EXTRA_HIT 5 / STR 4 / LIFESTEAL 3 / CRT 3 | なし | skeleton_rare×1 / essence_soul_1×1 |
| cr2_staff<br>沼癒しの杖 | 2 / staff / 1H | HEAL_POWER 8 / MAG 4 / MP_SAVE 5 / STATUS_RES 10 | なし | marsh_frog_rare×1 / essence_life_1×1 |
| cr2_staff_summer<br>光苔の杖 | 2 / staff / 1H | HEAL_POWER 10 / MAG 5 / OVERHEAL_SHIELD 15 / PARTY_BUFF_POWER 8 | なし | glowmoss_sprite_rare×1 / essence_light_1×1 |
| cr3_staff<br>古文の癒し杖 | 3 / staff / 1H | HEAL_POWER 10 / MAG 6 / OVERHEAL_SHIELD 15 / MP_SAVE 6 | なし | living_tome_rare×1 / essence_humanoid_demon_1×1 |
| cr2_tome<br>墓所の魔導書 | 2 / tome / 2H | MAG 4 / DOT_POWER 9 / WEAK_DMG 7 / MP_SAVE 5 | なし | skeleton_rare×1 / essence_soul_1×1 |
| cr2_tome_summer<br>炎舞の魔導書 | 2 / tome / 2H | MAG 5 / STATUS_ON_HIT:burn 12 / DOT_POWER 12 / MP_ON_HIT 2 | なし | fire_lizard_rare×1 / essence_fire_1×1 |
| cr3_tome<br>古代文字の魔導書 | 3 / tome / 2H | MAG 6 / MP_SAVE 6 / WEAK_DMG 9 / MP_ON_HIT 2 | なし | living_tome_rare×1 / essence_humanoid_demon_1×1 |
| cr3_instrument<br>歌う羽根の竪琴 | 3 / instrument / 2H | PARTY_BUFF_POWER 8 / MAG 6 / HEAL_POWER 10 / SPD 6 | なし | harpy_rare×1 / essence_spirit_1×1 |
| cr2_gun<br>野盗の短銃 | 2 / gun / 1H | CRT 3 / FIRST_HIT 18 / WEAK_DMG 7 / LUK 4 | なし | fort_bandit_rare×1 / essence_humanoid_demon_1×1 |
| cr3_gun<br>雷管の銃 | 3 / gun / 1H | STATUS_ON_HIT:paralysis 12 / CRT 4 / DEF_PIERCE 10 / FIRST_HIT 18 | なし | rogue_mage_rare×1 / essence_humanoid_demon_1×1 |
| cr2_whip<br>毒糸の鞭 | 2 / whip / 1H | STATUS_ON_HIT:bind 10 / VS_STATUS:bind 18 / STATUS_RATE:bind 9 / DEX 4 | なし | poison_spider_rare×1 / essence_life_1×1 |
| cr3_whip<br>封印紙の鞭 | 3 / whip / 1H | STATUS_ON_HIT:bind 12 / VS_STATUS:bind 18 / STATUS_RATE:bind 12 / DEX 6 | なし | paper_golem_rare×1 / essence_machine_1×1 |
| cr2_scythe_spring<br>怨念の鎌 | 2 / scythe / 2H | STATUS_ON_HIT:bleed 12 / LIFESTEAL 4 / VS_STATUS:bleed 18 / STR 5 | なし | wandering_armor_rare×1 / essence_dark_1×1 |
| cr3_scythe<br>群れ長の鎌 | 3 / scythe / 2H | STATUS_ON_HIT:bleed 12 / VS_STATUS:bleed 18 / LIFESTEAL 4 / STR 6 | なし | canyon_wolf_rare×1 / essence_soul_1×1 |
| cr2_fan<br>透き羽の扇 | 2 / fan / 1H | PARTY_BUFF_POWER 6 / MAG 4 / SPD 4 / MP_SAVE 5 | なし | wisp_dragonfly_rare×1 / essence_wind_1×1 |
| cr2_fan_autumn<br>月夜羽の扇 | 2 / fan / 1H | PARTY_BUFF_POWER 8 / MAG 3 / RES 6 / MP_SAVE 5 | なし | dark_crow_rare×1 / essence_wind_1×1 |
| tidal_sword<br>潮騒の剣 | 4 / sword / 1H | WEAK_DMG 10 / RES 8 / STR 7.9 / MAG 7.9 | なし | map3_drowned_neval_rare×1 / essence_humanoid_demon_2×1 |
| obsidian_sword<br>黒曜の剣 | 5 / sword / 1H | CRIT_DMG 15 / STR 14 / CRT 2.5 / FIRST_HIT 18 | なし | map4_obsid_sord_rare×1 / essence_humanoid_demon_2×2 |
| mirror_sword<br>水鏡の剣 | 4 / sword / 1H | RES 12 / COUNTER 6 / ELEM_DMG:water 9 / STR 7.9 | なし | map3_drowned_neval_rare×1 / essence_water_2×1 |
| craft_greatsword_s4<br>紅蓮の巨剣 | 4 / greatsword / 2H | CRIT_DMG 10 / STR 9 / ELEM_DMG:fire 9 / CRT 2.5 | なし | cursed_idol_rare×1 / essence_fire_2×1 |
| craft_greatsword_s6<br>魔断の大剣 | 6 / greatsword / 2H | VS_DEBUFFED 12 / STR 12 / MAG 11.3 / CRT 2.5 | なし | map5_core_lumegis_core×3 / essence_machine_2×1 |
| craft_katana_s4<br>雪切丸 | 4 / katana / 1H | CRT 5 / EVA 2 / ELEM_DMG:ice 9 / CRIT_DMG 8.5 | なし | iron_worm_rare×1 / essence_ice_2×1 |
| craft_katana_s6<br>飛燕丸 | 6 / katana / 1H | EXTRA_HIT 8 / CRT 5 / CRIT_DMG 8.5 / FIRST_HIT 18 | なし | map4_canopy_caeloth_core×3 / essence_wing_bug_2×1 |
| craft_dagger_s4<br>氷晶の短剣 | 4 / dagger / 1H | CRT 4 / SPD 5 / ELEM_DMG:ice 9 / CRIT_DMG 8.5 | なし | map3_palace_glacien_rare×1 / essence_ice_2×1 |
| craft_dagger_s6<br>吸血の短剣 | 6 / dagger / 1H | LIFESTEAL 4 / EVA 3 / DEX 11.3 / MAG 11.3 | なし | map3_drowned_neval_rare×1 / essence_life_2×1 |
| craft_axe_s4<br>灼熱の斧 | 4 / axe / 1H | STATUS_ON_HIT:burn 12 / STR 9 / ELEM_DMG:fire 9 / STATUS_RATE:burn 9.5 | なし | map3_palace_pyra_rare×1 / essence_fire_2×1 |
| craft_axe_s6<br>雷霆の戦斧 | 6 / axe / 2H | WEAK_DMG 12 / STR 15 / ELEM_DMG:thunder 9 / MAG 11.3 | なし | map5_tower_volkrax_rare×1 / essence_thunder_2×2 |
| craft_spear_s4<br>氷針の槍 | 4 / spear / 1H | STATUS_ON_HIT:freeze 8 / STR 9 / ELEM_DMG:ice 9 / STATUS_RATE:freeze 9.5 | なし | map3_palace_glacien_rare×1 / essence_ice_2×1 |
| craft_spear_s6<br>旋風の槍 | 6 / spear / 1H | EXTRA_HIT 8 / SPD 7 / CRT 2.5 / CRIT_DMG 8.5 | なし | map4_canopy_caeloth_core×3 / essence_wing_bug_2×1 |
| craft_bow_s4<br>氷雨の弓 | 4 / bow / 2H | STATUS_ON_HIT:freeze 9 / WEAK_DMG 10 / ELEM_DMG:ice 9 / STATUS_RATE:freeze 9.5 | なし | cursed_idol_rare×1 / essence_ice_2×1 |
| craft_bow_s6<br>疾風の弓 | 6 / bow / 2H | SPD 8 / EXTRA_HIT 8 / ELEM_DMG:wind 9 / CRT 2.5 | なし | map4_spring_aster_core×3 / essence_wind_2×1 |
| craft_hammer_s4<br>火山の戦鎚 | 4 / hammer / 2H | DEF_PIERCE 12 / STATUS_ON_HIT:burn 12 / ELEM_DMG:fire 9 / STATUS_RATE:burn 9.5 | なし | iron_worm_rare×1 / essence_fire_2×1 |
| craft_hammer_s6<br>雷鼓の鎚 | 6 / hammer / 2H | STATUS_ON_HIT:paralysis 12 / STR 13 / ELEM_DMG:thunder 9 / STATUS_RATE:paralysis 9.5 | なし | map5_tower_volkrax_rare×1 / essence_thunder_2×2 |
| craft_fist_s4<br>業火の拳 | 4 / fist / 2H | STATUS_ON_HIT:burn 12 / STR 9 / ELEM_DMG:fire 9 / STATUS_RATE:burn 9.5 | なし | map3_palace_pyra_rare×1 / essence_fire_2×1 |
| craft_fist_s6<br>旋風の拳 | 6 / fist / 2H | EVA 4 / SPD 9 / ELEM_DMG:wind 9 / STR 11.3 | なし | map4_ridge_zaig_core×3 / essence_wind_2×1 |
| craft_staff_s4<br>聖樹の杖 | 4 / staff / 1H | HEAL_POWER 12 / STATUS_RES 7 / ELEM_DMG:light 9 / MAG 7.9 | なし | map3_moon_aurea_rare×1 / essence_light_2×1 |
| craft_staff_s6<br>魔泉の杖 | 6 / staff / 1H | MP_SAVE 9 / MAG 14 / STR 11.3 / CRT 2.5 | なし | map4_spring_aster_core×3 / essence_spirit_2×1 |
| craft_tome_s4<br>氷輪の魔導書 | 4 / tome / 2H | MAG 10 / CRIT_DMG 12 / ELEM_DMG:ice 9 / CRT 2.5 | なし | map3_palace_glacien_rare×1 / essence_ice_2×1 |
| craft_tome_s6<br>魔導循環録 | 6 / tome / 2H | MP_SAVE 9 / MAG 14 / STR 11.3 / CRT 2.5 | なし | map5_core_lumegis_core×3 / essence_soul_2×1 |
| craft_instrument_s4<br>安息のリュート | 4 / instrument / 2H | HEAL_POWER 12 / STATUS_RES 8 / MAG 7.9 / MP_SAVE 5.5 | なし | cursed_idol_rare×1 / essence_spirit_2×1 |
| craft_instrument_s6<br>嵐の角笛 | 6 / instrument / 2H | PARTY_BUFF_POWER 9 / SPD 7 / ELEM_DMG:wind 9 / MAG 11.3 | なし | map4_canopy_caeloth_core×3 / essence_wind_2×1 |
| craft_gun_s4<br>雷銃イグニス | 4 / gun / 1H | DEF_PIERCE 10 / DEX 8 / ELEM_DMG:thunder 9 / MAG 7.9 | なし | iron_worm_rare×1 / essence_thunder_2×1 |
| craft_gun_s6<br>双星の銃 | 6 / gun / 1H | EXTRA_HIT 8 / CRT 6 / CRIT_DMG 8.5 / FIRST_HIT 18 | なし | map5_tower_arkon_core×3 / essence_machine_2×1 |
| craft_whip_s4<br>雷鳴の鞭 | 4 / whip / 1H | STATUS_ON_HIT:paralysis 12 / MAG 8 / ELEM_DMG:thunder 9 / STATUS_RATE:paralysis 9.5 | なし | map3_moon_nimbis_rare×1 / essence_thunder_2×1 |
| craft_whip_s6<br>血薔薇の鞭 | 6 / whip / 1H | LIFESTEAL 4 / STATUS_ON_HIT:bleed 12 / STATUS_RATE:bleed 9.5 / VS_STATUS:bleed 15 | なし | map3_palace_pyra_rare×1 / essence_life_2×1 |
| craft_scythe_s6<br>吸魂の大鎌 | 6 / scythe / 2H | LIFESTEAL 4 / STATUS_ON_HIT:bleed 12 / DOT_POWER 14 / ELEM_DMG:dark 9 | なし | map4_den_ryuzan_core×3 / essence_dark_2×1 |
| craft_fan_s6<br>春風の舞扇 | 6 / fan / 1H | PARTY_BUFF_POWER 9 / HEAL_POWER 10 / ELEM_DMG:wind 9 / MAG 11.3 | なし | map3_altar_selene_core×3 / essence_wind_2×1 |
| cr2_nox_requiem_staff<br>鎮魂の杖 | 2 / staff / 1H | HEAL_POWER 8 / TYPE_BONUS:undead 12 / MAG 4 / MP_SAVE 4 | なし | map2_nox_candle_wick×3 / essence_soul_1×1 |
| cr_map4_lightning_gun<br>雷穿ちの銃 | 5 / gun / 1H | ELEM_DMG:thunder 14 / TYPE_BONUS:machine 17 / DEF_PIERCE 9 / SPD 6 | なし | map4_ridge_zaig_core×3 / essence_thunder_2×2 |
| cr_map5_breach_hammer<br>破甲の戦槌 | 5 / hammer / 2H | DEF_PIERCE 12 / TYPE_BONUS:machine 17 / STR 9 / CRT 6 | なし | map5_foundry_bastion_core×3 / essence_machine_2×2 |
| cr_map5_drive_spear<br>貫機の槍 | 6 / spear / 1H | DEF_PIERCE 12 / SPD 9 / TYPE_BONUS:machine 13 / WEAK_DMG 9 | なし | map5_tower_arkon_core×3 / essence_machine_2×2 |
| cr_shield_stone<br>石守りの盾 | 2 / shield / 1H | DEF 4 / HP 18 / PHYS_CUT 3 / STATUS_RES:stun 7 | ELEM_RES:thunder 15 / ELEM_RES:water -10 | stone_giant_rare×1 / essence_earth_1×1 |
| cr_shield_coral<br>潮紋の小盾 | 3 / small_shield / 1H | RES 6 / MAGIC_CUT 3 / MP 10 / EVA 3 | ELEM_RES:water 20 / ELEM_RES:thunder -15 | map3_coral_shelka_core×3 / essence_life_1×1 |
| cr_shield_tide<br>潮壁の大盾 | 4 / great_shield / 1H | HP 28 / DEF 8 / MAGIC_CUT 4 / COUNTER 4 | ELEM_RES:fire 20 / ELEM_RES:thunder -15 | map3_palace_neptos_core×3 / essence_water_2×1 |
| cr_shield_star<br>星羽の小盾 | 5 / small_shield / 1H | HEAL_POWER 9 / RES 9 / MAG 7 / OVERHEAL_SHIELD 10 | ELEM_RES:light 20 / ELEM_RES:dark -15 | map4_spring_aster_core×3 / essence_soul_2×2 |
| cr_shield_dragon<br>竜鱗の盾 | 6 / shield / 1H | HP 45 / DEF 10 / COUNTER 6 / PHYS_CUT 4 | ELEM_RES:fire 30 / ELEM_RES:ice -25 | map4_den_ryuzan_core×3 / essence_beast_dragon_2×2 |
| cr_shield_machine<br>機殻の大盾 | 6 / great_shield / 1H | DEF 12 / RES 10 / MP_SAVE 6 / STATUS_RES:paralysis 12 | ELEM_RES:thunder 30 / ELEM_RES:water -25 | map5_tower_arkon_core×3 / essence_machine_2×2 |
| cr_shield_seal<br>封影の小盾 | 7 / small_shield / 1H | RES 13 / MAGIC_CUT 5 / MP 20 / STATUS_RES:seal 15 | ELEM_RES:dark 30 / ELEM_RES:light -25 | map5_null_azravel_core×3 / essence_humanoid_demon_3×2 |
| cr_oborozuki<br>朧月 | 1 / katana / 2H | DEX 3 / CRT 3 / FIRST_HIT 12 / EVA 2 | なし | cave_bat_rare×1 / essence_wing_bug_1×1 |
| cr_brute<br>ブルート | 1 / axe / 2H | STR 4 / HP 14 / DEF_PIERCE 5 / TYPE_BONUS:beast 12 | なし | wolf_pup_rare×1 / essence_beast_dragon_1×1 |
| cr_rainstaff<br>慈雨の長杖 | 1 / staff / 2H | HEAL_POWER 6 / MP 8 / MAG 2 / OVERHEAL_SHIELD 6 | なし | slime_rare×1 / essence_life_1×1 |
| cr_fairybell<br>フェアリーベル | 1 / instrument / 1H | PARTY_BUFF_POWER 5 / RES 3 / MP_SAVE 3 / EVA 2 | なし | prank_pixie_rare×1 / essence_spirit_1×1 |
| cr_granpierce<br>グランピアース | 2 / spear / 2H | STR 5 / DEF_PIERCE 7 / TYPE_BONUS:golem 14 / FIRST_HIT 12 | なし | stone_statue_rare×1 / essence_machine_1×1 |
| cr_bonecrusher<br>砕骨の大鎚 | 2 / hammer / 2H | STR 5 / STATUS_ON_HIT:stun 9 / VS_STATUS:stun 12 / HP 20 | なし | skeleton_rare×1 / essence_soul_1×1 |
| cr_aquafang<br>アクアファング | 4 / dagger / 1H | DEX 7 / LIFESTEAL 3 / ELEM_DMG:water 10 / EVA 3 | なし | map3_drowned_neval_rare×1 / essence_water_2×1 |
| cr_celestia<br>セレスティア | 4 / fan / 1H | MAG 7 / PARTY_BUFF_POWER 8 / HEAL_POWER 9 / RES 7 | なし | map3_altar_selene_core×3 / essence_spirit_2×1 |
| cr_glaciel<br>グラシエル | 4 / spear / 2H | DEX 7 / STATUS_ON_HIT:freeze 8 / VS_STATUS:freeze 12 / WEAK_DMG 9 | なし | map3_palace_glacien_rare×1 / essence_ice_2×1 |
| cr_nocturne<br>ノクターン | 4 / instrument / 1H | MP 16 / MP_SAVE 7 / PARTY_BUFF_POWER 8 / RES 8 | なし | map3_city_neris_core×3 / essence_soul_2×1 |
| cr_valheit<br>ヴァルハイト | 5 / greatsword / 2H | STR 10 / DEF_PIERCE 10 / CRIT_DMG 12 / HP 34 | なし | map4_obsid_sord_rare×1 / essence_earth_2×2 |
| cr_astral<br>アストラル | 5 / bow / 2H | DEX 10 / WEAK_DMG 11 / CRT 5 / ELEM_DMG:light 10 | なし | map4_spring_aster_core×3 / essence_light_2×2 |
| cr_solignis<br>ソル・イグニス | 6 / fist / 2H | STR 10 / EXTRA_HIT 7 / LIFESTEAL 3 / TYPE_BONUS:dragon 16 | なし | map4_den_ryuzan_core×3 / essence_beast_dragon_2×2 |
| cr_arcray<br>アークレイ | 6 / gun / 1H | DEX 12 / FIRST_HIT 16 / ELEM_DMG:thunder 12 / MP_ON_HIT 2 | なし | map5_tower_volkrax_rare×1 / essence_thunder_2×2 |
| cr_mercurius<br>メルクリウス | 6 / katana / 2H | DEX 11 / CRT 6 / EVA 4 / STATUS_RES:paralysis 12 | なし | map5_core_lumegis_core×3 / essence_machine_2×2 |
| cr_abysscode<br>アビスコード | 7 / tome / 2H | MAG 13 / MP_SAVE 9 / TYPE_BONUS:aberration 18 / STATUS_RES:seal 14 | なし | map5_null_azravel_core×3 / essence_humanoid_demon_3×2 |
| cr_mirage<br>ミラージュ | 1 / small_shield / 1H | EVA 3 / SPD 2 / RES 2 / EVA_COUNTER 3 | なし | cave_bat_rare×1 / essence_wing_bug_1×1 |
| cr_ironfang_guard<br>鉄牙の盾 | 1 / shield / 1H | STR 2 / COUNTER 4 / DEF 3 / HP 10 | なし | goblin_rare×1 / essence_humanoid_demon_1×1 |
| cr_beastwall<br>野獣の城壁 | 1 / great_shield / 1H | HP 18 / DEF 3 / PHYS_CUT 3 / STATUS_RES:stun 5 | なし | wolf_pup_rare×1 / essence_beast_dragon_1×1 |
| cr_ventoguard<br>ヴェントガード | 2 / small_shield / 1H | DEX 4 / EVA 3 / RES 3 / SPD 3 | ELEM_RES:wind 20 / ELEM_RES:earth -15 | wisp_dragonfly_rare×1 / essence_wind_1×1 |
| cr_granrock<br>グランロック | 2 / great_shield / 1H | DEF 5 / HP 22 / PHYS_CUT 3 / STATUS_RES:stun 8 | なし | stone_statue_rare×1 / essence_machine_1×1 |
| cr_lumiere<br>ルミエール | 4 / small_shield / 1H | MAG 6 / HEAL_POWER 8 / RES 7 / MP_SAVE 5 | ELEM_RES:light 20 / ELEM_RES:dark -15 | map3_moon_aurea_rare×1 / essence_light_2×1 |
| cr_pearlshell<br>パールシェル | 4 / shield / 1H | RES 9 / MAGIC_CUT 4 / MP 16 / STATUS_RES:freeze 10 | なし | map3_drowned_neval_rare×1 / essence_water_2×1 |
| cr_bronzebastion<br>ブロンズバスティオン | 4 / great_shield / 1H | DEF 9 / COUNTER 5 / PHYS_CUT 4 / STR 6 | なし | map3_palace_brass_rare×1 / essence_machine_2×1 |
| cr_shadowcrystal<br>黒晶の影盾 | 5 / small_shield / 1H | CRT 5 / EVA 4 / RES 8 / CRIT_DMG 9 | なし | map4_obsid_sord_rare×1 / essence_earth_2×2 |
| cr_voltguard<br>雷装盾ヴォルト | 5 / shield / 1H | MAGIC_CUT 4 / RES 10 / COUNTER 5 / STATUS_RES:paralysis 12 | ELEM_RES:thunder 25 / ELEM_RES:earth -20 | map4_ridge_zaig_core×3 / essence_thunder_2×2 |
| cr_obsidianwall<br>オブシディアン | 5 / great_shield / 1H | DEF 10 / HP 40 / PHYS_CUT 4 / STATUS_RES:stun 12 | ELEM_RES:earth 25 / ELEM_RES:water -15 | map4_obsid_sord_rare×1 / essence_earth_2×2 |
| cr_logica<br>演算盾ロジカ | 6 / small_shield / 1H | MAG 10 / MP 24 / MP_SAVE 7 / RES 10 | なし | map5_core_lumegis_core×3 / essence_machine_2×2 |
| cr_fulgur<br>フルグル | 6 / shield / 1H | DEX 10 / COUNTER 6 / DEF 10 / STATUS_RES:paralysis 12 | なし | map5_tower_volkrax_rare×1 / essence_thunder_2×2 |
| cr_furnacewall<br>炉心の城塞 | 5 / great_shield / 1H | HP 42 / DEF 10 / REGEN 2 / PHYS_CUT 4 | ELEM_RES:fire 25 / ELEM_RES:ice -20 | map5_foundry_bastion_core×3 / essence_machine_2×2 |

## 固有ドロップ：公開MAP1〜5

| ID・名前 | ★・種別・持ち方 | 固有候補4種 | 固定効果 | 素材・入手先 |
|---|---|---|---|---|
| u_storm_eagle<br>テンペスト | 3 / greatsword / 2H | STR 7 / WEAK_DMG 10 / SPD 5 / TYPE_BONUS:bird 15 | なし | map2_trail_valstorm |
| u_map2_sylvan_branch<br>森王の若枝弓 | 3 / bow / 2H | DEX 6 / WEAK_DMG 8 / TYPE_BONUS:plant 12 / CRT 5 | なし | map2_gate_sylvan |
| u_map3_coral_drop<br>潮断ち | 3 / hammer / 1H | STR 6 / DEF_PIERCE 7 / TYPE_BONUS:aquatic 12 / CRT 4 | なし | map3_coral_shelka |
| u_map3_neris_drop<br>沈都の鐘杖 | 4 / staff / 1H | MAG 7 / MP_SAVE 6 / ELEM_RES:water 10 / HEAL_POWER 6 | なし | map3_city_neris |
| u_map3_neptos_drop<br>海王の渦槍 | 4 / spear / 2H | STR 8 / SPD 5 / ELEM_DMG:water 12 / CRIT_DMG 9 | なし | map3_palace_neptos |
| u_map4_aster_drop<br>星詠みの長杖 | 5 / staff / 2H | HEAL_POWER 9 / OVERHEAL_SHIELD 12 / MP_SAVE 8 / MAG 9 | なし | map4_spring_aster |
| u_map4_caeloth_drop<br>天蓋の翼槍 | 6 / spear / 2H | SPD 9 / TYPE_BONUS:divine_beast 15 / WEAK_DMG 10 / CRT 6 | なし | map4_canopy_caeloth |
| u_map4_ryuzan_drop<br>原竜の灼角大剣 | 6 / greatsword / 2H | STR 12 / ELEM_DMG:fire 13 / DEF_PIERCE 10 / TYPE_BONUS:dragon 16 | なし | map4_den_ryuzan |
| u_map5_lumegis_drop<br>都心核の演算書 | 6 / tome / 2H | MAG 12 / MP_SAVE 9 / ELEM_DMG:thunder 12 / RES 10 | なし | map5_core_lumegis |
| u_map5_azravel_drop<br>零号の封印剣 | 7 / sword / 1H | TYPE_BONUS:aberration 19 / STR 14 / VS_STATUS:seal 12 / WEAK_DMG 10 | なし | map5_null_azravel |
| u_well_maul<br>井守の戦鎚 | 1 / hammer / 2H | STR 3 / DEF_PIERCE 6 / TYPE_BONUS:amorphous 12 / HP 12 | なし | map1_well_keeper |
| u_oathblade<br>黒騎士の誓剣 | 5 / greatsword / 2H | STR 9 / CRIT_DMG 12 / RES 8 / LIFESTEAL 3 | なし | map1_castle_mordred |
| u_cathedral<br>カテドラル | 2 / great_shield / 1H | DEF 5 / RES 4 / STATUS_RES:curse 8 / HP 20 | なし | map2_catacombs_verm |
| u_drowned_blade<br>沈都の黒刃 | 4 / katana / 2H | DEX 7 / CRIT_DMG 10 / STATUS_ON_HIT:bleed 10 / VS_STATUS:bleed 12 | なし | map3_city_zalk |
| u_leviaguard<br>レヴィアガード | 4 / great_shield / 1H | DEF 8 / RES 8 / COUNTER 5 / HP 30 | なし | map3_palace_triton |
| u_orion<br>オリオンの星弦 | 6 / bow / 2H | DEX 11 / CRT 6 / WEAK_DMG 11 / FIRST_HIT 16 | なし | map4_canopy_orion |
| u_blackkey<br>黒鍵 | 5 / dagger / 1H | DEX 9 / STATUS_ON_HIT:seal 10 / VS_STATUS:seal 14 / EVA 4 | なし | map5_seal_gramus |
| u_velgrade<br>ヴェルグラード | 6 / axe / 2H | STR 12 / DEF_PIERCE 12 / TYPE_BONUS:machine 16 / HP 38 | なし | map5_core_vertig |
| u_bounty_almiraj_new<br>ラピッドガード | 1 / small_shield / 1H | SPD 3 / EVA 3 / RES 2 / FIRST_SPD 8 | なし | map1_bounty_almiraj |
| u_bounty_oberon_new<br>フェアリーエイジス | 1 / shield / 1H | RES 3 / MAGIC_CUT 3 / HEAL_POWER 4 / MP 7 | なし | map1_bounty_oberon |
| u_bounty_grimgar_new<br>巨獣の城壁 | 3 / great_shield / 1H | HP 28 / DEF 7 / COUNTER 4 / PHYS_CUT 3 | なし | map1_bounty_grimgar |
| u_bounty_morvan_new<br>冥灯の盾 | 2 / shield / 1H | RES 5 / MP_SAVE 4 / MAGIC_CUT 3 / STATUS_RES:curse 8 | なし | map2_bounty_morvan |
| u_bounty_gald_new<br>グランファング | 2 / axe / 2H | STR 5 / DEF_PIERCE 7 / CRIT_DMG 8 / HP 18 | なし | map2_bounty_gald |
| u_bounty_aerok_new<br>シルフィード | 3 / small_shield / 1H | EVA 4 / SPD 5 / RES 5 / EVA_COUNTER 4 | なし | map2_bounty_aerok |
| u_bounty_naglas_new<br>深碧の魔導書 | 4 / tome / 2H | MAG 8 / MP_ON_HIT 2 / ELEM_DMG:water 10 / RES 6 | なし | map2_bounty_naglas |
| u_bounty_barl_new<br>マリンガード | 3 / shield / 1H | DEF 6 / RES 6 / STATUS_RES:poison 10 / COUNTER 4 | なし | map3_bounty_barl |
| u_bounty_caelum_new<br>スカイフェザー | 3 / bow / 2H | DEX 6 / SPD 5 / WEAK_DMG 8 / CRT 4 | なし | map3_bounty_caelum |
| u_bounty_delgis_new<br>幻潮の小盾 | 4 / small_shield / 1H | EVA 4 / RES 8 / MAGIC_CUT 3 / EVA_COUNTER 5 | なし | map3_bounty_delgis |
| u_bounty_morla_new<br>ディープバイト | 5 / whip / 1H | DEX 9 / STATUS_ON_HIT:toxic 10 / DOT_POWER:toxic 12 / LIFESTEAL 3 | なし | map3_bounty_morla |
| u_bounty_ashkarn_new<br>灰燼の大盾 | 4 / great_shield / 1H | HP 32 / RES 8 / MAGIC_CUT 4 / COUNTER 4 | なし | map4_bounty_ashkarn |
| u_bounty_obsidurn_new<br>ノクティス | 5 / greatsword / 2H | STR 10 / ELEM_DMG:dark 11 / LIFESTEAL 3 / CRIT_DMG 11 | なし | map4_bounty_obsidurn |
| u_bounty_stellar_new<br>ステラ | 5 / small_shield / 1H | HEAL_POWER 9 / MP 18 / RES 9 / EVA 4 | なし | map4_bounty_stellar |
| u_bounty_kaized_new<br>ドラグニス | 6 / shield / 1H | STR 9 / COUNTER 6 / DEF 11 / HP 36 | なし | map4_bounty_kaized |
| u_bounty_gearwulf_new<br>メタルファング | 5 / shield / 1H | DEX 8 / COUNTER 5 / DEF 9 / TYPE_BONUS:machine 15 | なし | map5_bounty_gearwulf |
| u_bounty_voldrant_new<br>ゼロバレル | 6 / gun / 1H | DEX 12 / FIRST_HIT 17 / DEF_PIERCE 11 / CRT 6 | なし | map5_bounty_voldrant |
| u_bounty_asmod_new<br>アンチマジカ | 6 / shield / 1H | RES 12 / MAGIC_CUT 5 / MP_SAVE 7 / STATUS_RES:seal 12 | なし | map5_bounty_asmod |
| u_bounty_nullox_new<br>エターナルバスティオン | 7 / great_shield / 1H | HP 50 / RES 13 / MAGIC_CUT 5 / STATUS_RES:doom 12 | なし | map5_bounty_nullox |

