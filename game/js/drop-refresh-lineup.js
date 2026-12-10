// 不足している通常装備と、別★にも出現する賞金首の地点別固有品。
import { craftAccess } from './craft-access.js?v=rarity-release-1';
import { armorAcquisitionDefinition, individualDefinition } from './individual-equipment.js?v=rarity-release-1';

const NORMAL_ADDITIONS = [
  // id, 標準装備ID, 名称, 固定効果, 説明, 通常攻撃の追加属性
  ['dr1_guard_sword','sword_t2','衛兵の剣',{DEF:2},'威力を抑え、防御を補う剣。'],
  ['dr1_reach_greatsword','greatsword_t2','裂帛の大剣',{STR:2},'低めの基礎威力を腕力で補う大剣。'],
  ['dr1_scout_dagger','dagger_t2','斥候の短剣',{DEX:2},'器用さを補う短剣。'],
  ['dr1_aim_bow','bow_t2','照準の弓',{HIT:6},'狙いを定めやすい弓。'],
  ['dr1_guard_fist','fist_t2','組手の拳具',{DEF:2},'打ち合いで身を守る拳具。'],
  ['dr1_water_tome','tome_t2','水紋の魔導書',{},'通常攻撃に水属性を加える魔導書。','water'],
  ['dr1_aim_gun','gun_t2','長照準の銃',{HIT:6},'威力よりも命中を優先した銃。'],
  ['dr1_beast_whip','whip_t2','獣払いの鞭',{'TYPE_BONUS:beast':8},'獣に強い鞭。'],
  ['dr1_magic_scythe','scythe_t2','霊刃の鎌',{MAG:2},'魔力を補う鎌。'],
  ['dr1_resist_fan','fan_t2','護符の扇',{RES:2},'魔法への備えを補う扇。'],
  ['dr1_water_cloak','cloak_t2','水除けの外套',{'ELEM_RES:water':8},'水属性への耐性を持つ外套。'],
  ['dr1_mana_necklace','necklace_t2','清泉の首飾り',{MP:2},'MPを補う首飾り。'],
];

const STAR_TWO_ADDITIONS = [
  // 標準品の基礎性能を少し下げ、特定の敵・属性で選べるようにする。
  ['dr2_quarry_axe','axe_t4','石割りの斧',{'TYPE_BONUS:golem':12},'基礎威力を抑え、ゴーレムへの攻撃を強める斧。'],
  ['dr2_earth_gauntlet','heavy_arm_t4','土守りの籠手',{'ELEM_RES:earth':12},'基礎防御を抑え、地属性への耐性を高める重装腕防具。'],
  ['dr2_wind_hood','light_head_t4','風よけの頭巾',{'ELEM_RES:wind':12},'基礎性能を抑え、風属性への耐性を高める軽装頭防具。'],
];

// 再利用する同★標準品は変更せず、落ちる選択肢だけ追加する。
// 属性・状態異常の対策は踏破前にも使える通常品に置く。
const MID_STAR_ADDITIONS = {
  3: [
    ['dr3_beast_greatsword','greatsword_t6','獣狩りの大剣',{'TYPE_BONUS:beast':13},'獣に強い代わりに基礎威力を抑えた大剣。'],
    ['dr3_highwind_bow','bow_t6','峡風の弓',{HIT:8},'風の強い山道でも狙いやすい弓。'],
    ['dr3_shell_bow','bow_t6','殻砕きの弓',{DEF_PIERCE:9},'硬い殻や装甲を持つ相手を狙う弓。'],
    ['dr3_tide_hammer','hammer_t6','潮打ちの鎚',{},'通常攻撃に水属性を加える鎚。','water'],
    ['dr3_tidal_cuirass','heavy_body_t6','潮壁の胸甲',{'ELEM_RES:water':14},'水属性対策の重装胴防具。'],
    ['dr3_pass_hood','medium_head_t6','風切りの鉢金',{'ELEM_RES:wind':14},'風属性対策の中装頭防具。'],
    ['dr3_shell_shield','shield_t3','珊瑚の盾',{'ELEM_RES:pierce':14},'突属性対策の盾。'],
    ['dr3_rock_bastion','great_shield_t3','崖守りの大盾',{'ELEM_RES:blunt':14},'打属性対策の大盾。'],
    ['dr3_salt_cloak','cloak_t6','潮除けの外套',{'ELEM_RES:water':14},'水属性対策のマント。'],
    ['dr3_clear_ring','ring_t6','澄心の指輪',{'STATUS_RES:confusion':18},'混乱耐性を優先した指輪。'],
    ['dr3_ebb_charm','charm_t6','引き潮のお守り',{'ELEM_RES:water':14},'水属性対策のお守り。'],
    ['dr3_wake_charm','charm_t6','潮目覚めのお守り',{'STATUS_RES:sleep':18},'睡眠耐性を優先したお守り。'],
  ],
  4: [
    ['dr4_cinder_katana','katana_t8','火花の刀',{},'通常攻撃に火属性を加える刀。','fire'],
    ['dr4_quiet_staff','staff_t8','静謐の杖',{MP_SAVE:6},'MPを節約し、長い戦闘に備える杖。'],
    ['dr4_obsidian_tome','tome_t8','黒曜の魔導書',{'ELEM_DMG:earth':12},'地属性の魔法を強める魔導書。'],
    ['dr4_ash_helm','heavy_head_t8','灰降りの兜',{'ELEM_RES:fire':16},'火属性対策の重装頭防具。'],
    ['dr4_pressure_mail','heavy_body_t8','水圧守りの甲冑',{'ELEM_RES:water':16},'水属性対策の重装胴防具。'],
    ['dr4_glass_gauntlet','heavy_arm_t8','硝石の籠手',{'ELEM_RES:slash':16},'斬属性対策の重装腕防具。'],
    ['dr4_clean_hood','medium_head_t8','煤払いの革兜',{'STATUS_RES:blind':22},'暗闇耐性を優先した中装頭防具。'],
    ['dr4_glass_bracer','medium_arm_t8','黒玻璃の腕巻き',{'ELEM_RES:earth':16},'地属性対策の中装腕防具。'],
    ['dr4_echo_hat','light_head_t8','残響の帽子',{'STATUS_RES:silence':22},'沈黙耐性を優先した軽装頭防具。'],
    ['dr4_spring_gloves','light_arm_t8','泉糸の手袋',{HEAL_RECEIVED:8},'受ける回復を補う軽装腕防具。'],
    ['dr4_vent_cloak','cloak_t8','火口風のケープ',{'ELEM_RES:fire':16},'火属性対策のマント。'],
    ['dr4_mist_ring','ring_t8','霞見の指輪',{'STATUS_RES:blind':22},'暗闇耐性を優先した指輪。'],
    ['dr4_current_bracelet','bracelet_t8','流紋の腕輪',{'ELEM_RES:water':16},'水属性対策の腕輪。'],
    ['dr4_spark_bracelet','bracelet_t8','散火の腕輪',{'STATUS_RES:burn':22},'火傷耐性を優先した腕輪。'],
  ],
  5: [
    ['dr5_machine_sword','sword_t10','機断ちの剣',{'TYPE_BONUS:machine':17},'機械への攻撃に特化した剣。'],
    ['dr5_heat_greatsword','greatsword_t10','熔晶の大剣',{},'通常攻撃に火属性を加える大剣。','fire'],
    ['dr5_greatsword_repeat','greatsword_t10','二連の重刃',{EXTRA_HIT:8},'基本威力より追撃を重視した大剣。'],
    ['dr5_dagger_crit','dagger_t10','星穿ちの短剣',{CRT:8},'会心を出しやすい短剣。'],
    ['dr5_dagger_spirit','dagger_t10','霊裂きの短剣',{'TYPE_BONUS:spirit':17},'霊体への攻撃に特化した短剣。'],
    ['dr5_demon_spear','spear_t10','破魔の長槍',{'TYPE_BONUS:demon':17},'悪魔への攻撃に特化した槍。'],
    ['dr5_shock_hammer','hammer_t10','雷導の鎚',{},'通常攻撃に雷属性を加える鎚。','thunder'],
    ['dr5_heal_staff','staff_t10','泉術の杖',{HEAL_POWER:9},'基礎魔力補助より回復効果を重視した杖。'],
    ['dr5_fire_tome','tome_t10','灼熱の魔導書',{'ELEM_DMG:fire':14},'火属性の魔法を強める魔導書。'],
    ['dr5_prayer_instrument','instrument_t10','星祈りの竪琴',{MP_SAVE:8},'支援を続けるためMPを節約する楽器。'],
    ['dr5_whip_repeat','whip_t10','鎖環の鞭',{EXTRA_HIT:8},'基本威力より追撃を重視した鞭。'],
    ['dr5_furnace_helm','heavy_head_t10','耐熱の角兜',{'ELEM_RES:fire':18},'火属性対策の重装頭防具。'],
    ['dr5_arc_cuirass','heavy_body_t10','絶縁の戦鎧',{'ELEM_RES:thunder':18},'雷属性対策の重装胴防具。'],
    ['dr5_press_gauntlet','heavy_arm_t10','炉圧の籠手',{'ELEM_RES:blunt':18},'打属性対策の重装腕防具。'],
    ['dr5_spark_visor','medium_head_t10','閃光の鉢金',{'STATUS_RES:blind':26},'暗闇耐性を優先した中装頭防具。'],
    ['dr5_metal_vest','medium_body_t10','耐刃の革鎧',{'ELEM_RES:slash':18},'斬属性対策の中装胴防具。'],
    ['dr5_ground_bracer','medium_arm_t10','接地の射籠手',{'STATUS_RES:paralysis':26},'麻痺耐性を優先した中装腕防具。'],
    ['dr5_clean_veil','light_head_t10','解呪のヴェール',{'STATUS_RES:curse':26},'呪い耐性を優先した軽装頭防具。'],
    ['dr5_insulated_wrap','light_arm_t10','雷絶ちの腕布',{'ELEM_RES:thunder':18},'雷属性対策の軽装腕防具。'],
    ['dr5_steam_cloak','cloak_t10','灼煙の肩掛け',{'ELEM_RES:fire':18},'火属性対策のマント。'],
    ['dr5_soot_ring','ring_t10','煤避けの指輪',{'STATUS_RES:blind':26},'暗闇耐性を優先した指輪。'],
    ['dr5_shock_ring','ring_t10','電光返しの指輪',{'ELEM_RES:thunder':18},'雷属性対策の指輪。'],
    ['dr5_depth_ring','ring_t10','深海の指輪',{'ELEM_RES:water':18},'水属性対策の指輪。'],
    ['dr5_forge_necklace','necklace_t10','溶鉱の首飾り',{'ELEM_RES:fire':18},'火属性対策の首飾り。'],
    ['dr5_voice_necklace','necklace_t10','復唱の首飾り',{'STATUS_RES:silence':26},'沈黙耐性を優先した首飾り。'],
    ['dr5_wound_bracelet','bracelet_t10','止血の腕輪',{'STATUS_RES:bleed':26},'出血耐性を優先した腕輪。'],
    ['dr5_light_bracelet','bracelet_t10','星避けの腕輪',{'ELEM_RES:light':18},'光属性対策の腕輪。'],
    ['dr5_circuit_charm','charm_t10','回路守りの護符',{'STATUS_RES:paralysis':26},'麻痺耐性を優先した護符。'],
  ],
  6: [
    ['dr6_dragon_sword','sword_t12','竜牙断ちの剣',{'TYPE_BONUS:dragon':19},'竜への攻撃に特化した剣。'],
    ['dr6_glint_sword','sword_t12','閃晶の剣',{CRT:9},'会心を出しやすい剣。'],
    ['dr6_frost_sword','sword_t12','氷紋の剣',{},'通常攻撃に氷属性を加える剣。','ice'],
    ['dr6_core_greatsword','greatsword_t12','中枢割りの大剣',{'TYPE_BONUS:machine':19},'中枢の機械に強い大剣。'],
    ['dr6_guard_greatsword','greatsword_t12','守陣の大剣',{PHYS_CUT:6},'大剣を構え、物理被害を軽減する。'],
    ['dr6_dart_dagger','dagger_t12','隙穿ちの小刃',{FIRST_HIT:12},'初撃を重視した短剣。'],
    ['dr6_echo_dagger','dagger_t12','双響の短剣',{EXTRA_HIT:9},'連撃を重視した短剣。'],
    ['dr6_dragon_axe','axe_t12','竜鱗割りの斧',{DEF_PIERCE:13},'高い物理防御を抜く斧。'],
    ['dr6_watch_bow','bow_t12','観測者の弓',{HIT:10},'高回避の相手を狙う弓。'],
    ['dr6_lux_bow','bow_t12','天蓋の光弓',{},'通常攻撃に光属性を加える弓。','light'],
    ['dr6_crystal_hammer','hammer_t12','晶壁砕きの鎚',{'TYPE_BONUS:golem':19},'ゴーレムへの攻撃に特化した鎚。'],
    ['dr6_focus_fist','fist_t12','一閃の拳具',{CRIT_DMG:18},'会心時の一撃を重視した拳具。'],
    ['dr6_thunder_tome','tome_t12','雷紋の回路書',{'ELEM_DMG:thunder':16},'雷属性の魔法を強める魔導書。'],
    ['dr6_tome_seal','tome_t12','封魔対策書',{'STATUS_RES:seal':30},'封印耐性を優先した魔導書。'],
    ['dr6_resonant_instrument','instrument_t12','共鳴の竪琴',{PARTY_BUFF_POWER:10},'味方への支援効果を重視する楽器。'],
    ['dr6_scope_gun','gun_t12','中枢照準銃',{HIT:10},'命中を重視した銃。'],
    ['dr6_conductor_whip','whip_t12','導雷の鞭',{},'通常攻撃に雷属性を加える鞭。','thunder'],
    ['dr6_whip_dragon','whip_t12','竜絡みの鞭',{'TYPE_BONUS:dragon':19},'竜への攻撃に特化した鞭。'],
    ['dr6_arc_scythe','scythe_t12','回路絶ちの鎌',{'TYPE_BONUS:machine':19},'機械への攻撃に特化した鎌。'],
    ['dr6_mirror_scythe','scythe_t12','幻刃の鎌',{CRT:9},'会心を出しやすい鎌。'],
    ['dr6_seal_fan','fan_t12','封返しの扇',{'STATUS_RES:seal':30},'封印耐性を優先した扇。'],
    ['dr6_energy_fan','fan_t12','節律の扇',{MP_SAVE:9},'支援を続けるためMPを節約する扇。'],
    ['dr6_ember_arm','heavy_arm_t12','竜火の腕甲',{'ELEM_RES:fire':20},'火属性対策の重装腕防具。'],
    ['dr6_clear_hood','medium_head_t12','混迷よけの額当て',{'STATUS_RES:confusion':30},'混乱耐性を優先した中装頭防具。'],
    ['dr6_drake_coat','medium_body_t12','竜息の革甲',{'ELEM_RES:fire':20},'火属性対策の中装胴防具。'],
    ['dr6_corr_arm','medium_arm_t12','防蝕の革手',{'STATUS_RES:toxic':30},'猛毒耐性を優先した中装腕防具。'],
    ['dr6_song_hood','light_head_t12','声守りの頭巾',{'STATUS_RES:silence':30},'沈黙耐性を優先した軽装頭防具。'],
    ['dr6_arc_robe','light_body_t12','絶縁の法衣',{'ELEM_RES:thunder':20},'雷属性対策の軽装胴防具。'],
    ['dr6_ward_glove','light_arm_t12','呪除けの手袋',{'STATUS_RES:curse':30},'呪い耐性を優先した軽装腕防具。'],
    ['dr6_arc_ring','ring_t12','電流避けの印環',{'ELEM_RES:thunder':20},'雷属性対策の指輪。'],
    ['dr6_voice_necklace','necklace_t12','詠唱守りの首飾り',{'STATUS_RES:silence':30},'沈黙耐性を優先した首飾り。'],
    ['dr6_frost_bracelet','bracelet_t12','氷殻の腕輪',{'ELEM_RES:ice':20},'氷属性対策の腕輪。'],
    ['dr6_poison_bracelet','bracelet_t12','猛毒除けの腕輪',{'STATUS_RES:toxic':30},'猛毒耐性を優先した腕輪。'],
  ],
  7: [
    ['dr7_seal_sword','sword_t14','封骸狩りの剣',{'TYPE_BONUS:undead':21},'不死への攻撃に特化した剣。'],
    ['dr7_void_sword','sword_t14','虚光の剣',{},'通常攻撃に光属性を加える剣。','light'],
    ['dr7_crit_sword','sword_t14','天星の細剣',{CRT:10},'会心を出しやすい剣。'],
    ['dr7_guard_greatsword','greatsword_t14','零号護衛大剣',{PHYS_CUT:7},'物理の被害を軽減する大剣。'],
    ['dr7_break_greatsword','greatsword_t14','装甲断ちの大剣',{DEF_PIERCE:14},'高い物理防御を抜く大剣。'],
    ['dr7_light_greatsword','greatsword_t14','黎明の大剣',{},'通常攻撃に光属性を加える大剣。','light'],
    ['dr7_katana_art','katana_t14','一点の太刀',{WEAPON_SKILL_DMG:11},'通常より武技で強みを出す刀。'],
    ['dr7_katana_speed','katana_t14','星影の刀',{FIRST_SPD:12},'初動の速さを重視した刀。'],
    ['dr7_dagger_open','dagger_t14','解錠の短剣',{FIRST_HIT:13},'初撃を重視した短剣。'],
    ['dr7_dagger_rapid','dagger_t14','三日月の小刃',{EXTRA_HIT:10},'連撃を重視した短剣。'],
    ['dr7_dagger_ward','dagger_t14','呪返しの短剣',{'STATUS_RES:curse':34},'呪い耐性を優先した短剣。'],
    ['dr7_thunder_axe','axe_t14','雷心の斧',{},'通常攻撃に雷属性を加える斧。','thunder'],
    ['dr7_machine_axe','axe_t14','装置砕きの戦斧',{'TYPE_BONUS:machine':21},'機械への攻撃に特化した斧。'],
    ['dr7_barrier_spear','spear_t14','結界守りの槍',{'ELEM_RES:dark':22},'闇属性耐性を優先した槍。'],
    ['dr7_bolt_spear','spear_t14','穿陣の槍',{HIT:12},'高回避の相手を狙う槍。'],
    ['dr7_focus_bow','bow_t14','零環の弓',{HIT:12},'命中を重視した弓。'],
    ['dr7_dragon_bow','bow_t14','竜眼狙いの弓',{'TYPE_BONUS:dragon':21},'竜への攻撃に特化した弓。'],
    ['dr7_crit_bow','bow_t14','星墜としの弓',{CRIT_DMG:20},'会心時の一撃を重視した弓。'],
    ['dr7_core_hammer','hammer_t14','心核砕きの鎚',{'TYPE_BONUS:golem':21},'ゴーレムへの攻撃に特化した鎚。'],
    ['dr7_light_hammer','hammer_t14','暁鐘の大鎚',{},'通常攻撃に光属性を加える鎚。','light'],
    ['dr7_crit_fist','fist_t14','星衝の拳',{CRT:10},'会心を出しやすい拳具。'],
    ['dr7_repeat_fist','fist_t14','連環の拳具',{EXTRA_HIT:10},'連撃を重視した拳具。'],
    ['dr7_ward_fist','fist_t14','受け流しの手甲',{EVA:8},'回避しやすさを優先した拳具。'],
    ['dr7_prayer_staff','staff_t14','終祷の杖',{HEAL_POWER:12},'基礎魔法補助より回復効果を重視した杖。'],
    ['dr7_solar_tome','tome_t14','白暁の書',{'ELEM_DMG:light':18},'光属性の魔法を強める魔導書。'],
    ['dr7_null_tome','tome_t14','封印抑制録',{'STATUS_RES:seal':34},'封印耐性を優先した魔導書。'],
    ['dr7_chorus_instrument','instrument_t14','守奏の竪琴',{PARTY_BUFF_POWER:12},'味方への支援効果を重視する楽器。'],
    ['dr7_dawn_instrument','instrument_t14','息継ぎの銀笛',{MP_SAVE:10},'支援を続けるためMPを節約する楽器。'],
    ['dr7_scope_gun','gun_t14','零式観測銃',{HIT:12},'命中を重視した銃。'],
    ['dr7_armor_gun','gun_t14','装甲貫徹銃',{DEF_PIERCE:14},'硬い装甲を狙う銃。'],
    ['dr7_lux_gun','gun_t14','白光銃',{},'通常攻撃に光属性を加える銃。','light'],
    ['dr7_chain_whip','whip_t14','連環の鎖鞭',{EXTRA_HIT:10},'連撃を重視した鞭。'],
    ['dr7_wind_whip','whip_t14','風切りの鞭',{},'通常攻撃に風属性を加える鞭。','wind'],
    ['dr7_machine_whip','whip_t14','配線刈りの鞭',{'TYPE_BONUS:machine':21},'機械への攻撃に特化した鞭。'],
    ['dr7_ghost_scythe','scythe_t14','幽明の刈鎌',{'TYPE_BONUS:ghost':21},'亡霊への攻撃に特化した鎌。'],
    ['dr7_shadow_scythe','scythe_t14','深影の大鎌',{},'通常攻撃に闇属性を加える鎌。','dark'],
    ['dr7_ritual_scythe','scythe_t14','儀刃の鎌',{MP_SAVE:10},'技能を続けるためMPを節約する鎌。'],
    ['dr7_veil_fan','fan_t14','遮光の扇',{'ELEM_RES:light':22},'光属性耐性を優先した扇。'],
    ['dr7_song_fan','fan_t14','輪舞の扇',{PARTY_BUFF_POWER:12},'味方への支援効果を重視した扇。'],
    ['dr7_storm_fan','fan_t14','烈風の扇',{'ELEM_DMG:wind':18},'風属性の魔法を強める扇。'],
    ['dr7_light_shield','shield_t7','閃光除けの盾',{'ELEM_RES:light':22},'光属性対策の盾。'],
    ['dr7_dusk_shield','great_shield_t7','宵守の大盾',{'ELEM_RES:dark':22},'闇属性対策の大盾。'],
    ['dr7_voice_cloak','cloak_t14','詠守りのマント',{'STATUS_RES:silence':34},'沈黙耐性を優先したマント。'],
    ['dr7_stable_ring','ring_t14','静心の印環',{'STATUS_RES:confusion':34},'混乱耐性を優先した指輪。'],
    ['dr7_voice_necklace','necklace_t14','失声除けの首飾り',{'STATUS_RES:silence':34},'沈黙耐性を優先した首飾り。'],
    ['dr7_thunder_necklace','necklace_t14','雷折りの首飾り',{'ELEM_RES:thunder':22},'雷属性対策の首飾り。'],
    ['dr7_dusk_necklace','necklace_t14','闇よけの首飾り',{'ELEM_RES:dark':22},'闇属性対策の首飾り。'],
    ['dr7_curse_bracelet','bracelet_t14','呪断ちの腕輪',{'STATUS_RES:curse':34},'呪い耐性を優先した腕輪。'],
    ['dr7_blunt_bracelet','bracelet_t14','砕撃除けの腕輪',{'ELEM_RES:blunt':22},'打属性対策の腕輪。'],
    ['dr7_storm_bracelet','bracelet_t14','風守りの腕輪',{'ELEM_RES:wind':22},'風属性対策の腕輪。'],
    ['dr7_seal_charm','charm_t14','開印の護符',{'STATUS_RES:seal':34},'封印耐性を優先した護符。'],
    ['dr7_stone_charm','charm_t14','石肌除けの護符',{'STATUS_RES:petrify':34},'石化耐性を優先した護符。'],
    ['dr7_abyss_charm','charm_t14','深影除けの護符',{'ELEM_RES:dark':22},'闇属性対策の護符。'],
  ],
};

// 旧の固有抽選からテーマを1つだけ引継ぐ。新方式で取得する個体にのみ保存する。
const RARITY_DROP_IDENTITY = {
  u_bounty_almiraj_new: { FIRST_SPD: 8 },
  u_bounty_oberon_new: { HEAL_POWER: 4 },
  u_bounty_grimgar_new: { COUNTER: 4 },
  u_stone_giant: { ALL_STATUS_RES: 6 },
  cr1_sword: { 'TYPE_BONUS:humanoid': 13 },
};

const NAMED_ADDITIONS = [
  // 敵, 元の固有品, 地点★, 名称, 固定効果
  ['map4_bounty_obsidurn','u_bounty_obsidurn_new',4,'黒曜ノクティス',{'ELEM_RES:dark':8}],
  ['map4_bounty_ashkarn','u_bounty_ashkarn_new',5,'熾火の大盾',{'ELEM_RES:fire':9}],
  ['map5_bounty_voldrant','u_bounty_voldrant_new',5,'試式ゼロバレル',{HIT:6}],
  ['map5_bounty_asmod','u_bounty_asmod_new',5,'抗蝕のアンチマジカ',{'VS_STATUS:curse':8}],
];

function register(data, def, overlay) {
  if (data.equipment.has(def.id)) throw new Error('追加装備のIDが重複：'+def.id);
  for (const key of Object.keys(def.intrinsicEffects ?? {})) {
    if (!data.affixV2?.registry.get(key)?.supported) throw new Error('追加装備の固定効果が不正：'+def.id+':'+key);
  }
  if (def.addedElement && !data.elements.has(def.addedElement)) throw new Error('追加装備の属性が不正：'+def.id);
  data.equipment.set(def.id,def);
  overlay.set(def.id,def);
}
const activeDefinition = (data,id) => armorAcquisitionDefinition(data,id) ?? individualDefinition(data,id);
const destination = (data,base) => base.armorStatus ? data.armorEquipment.definitions : data.individualEquipment.definitions;
const exclude = (effects,element) => [...Object.keys(effects),...(element ? ['ELEMENT:'+element] : [])];

export function installDropRefreshLineup(data) {
  if (data.dropRefreshNamedOverrides) return;
  const overrides = new Map();
  for (const [star,rows] of [[1,NORMAL_ADDITIONS],[2,STAR_TWO_ADDITIONS],...Object.entries(MID_STAR_ADDITIONS).map(([key,rows])=>[Number(key),rows])])
  for (const [id,source,name,intrinsicEffects,recipeDescription,element] of rows) {
    const base = activeDefinition(data,source);
    if (base?.star!==star || base.unique) throw new Error(`★${star}追加装備の参照元が不正：${source}`);
    const addedElement = element ?? null;
    const weaponBase = base.slot==='weapon' ? craftAccess(data,base)?.recipe?.weaponBase ?? base.weaponBase : undefined;
    const def = { ...base,id,name,weaponBase,source:'ドロップ',unique:false,recipeId:undefined,recipeDescription,
      uniquePool:undefined,affixV2Unavailable:false,addedElement,intrinsicEffects,
      excludedCommonIds:exclude(intrinsicEffects,addedElement),dropBaseMultiplier:0.89,
      ...(base.armorStatus ? {armorStatus:'public',armorClassification:'generic'} : {individualStatus:'public',individualDrop:true}) };
    register(data,def,destination(data,base));
  }
  for (const [source,original,star,name,intrinsicEffects] of NAMED_ADDITIONS) {
    const base = activeDefinition(data,original);
    if (!base?.unique || !data.monsters.has(source)) throw new Error('賞金首の追加装備の参照元が不正：'+original);
    const id = original+'_s'+star;
    const excludedCommonIds = exclude(intrinsicEffects,base.addedElement);
    const uniquePool = Object.fromEntries(Object.entries(base.uniquePool ?? {}).filter(([key])=>!excludedCommonIds.includes(key)));
    // ★に依存する基礎値は新★の表を参照。元のID、★、効果は変更しない。
    const def = { ...base,id,name,source,star,itemLv:star*10+1,weaponBase:undefined,recipeId:undefined,
      intrinsicEffects,excludedCommonIds,uniquePool,dropBaseMultiplier:0.95,recipeDescription:'賞金首の固有装備。' };
    register(data,def,destination(data,base));
    overrides.set(source+':'+star,id);
  }
  data.dropRefreshNamedOverrides = overrides;
  data.dropRefreshFixedIdentity = new Map(Object.entries(RARITY_DROP_IDENTITY));
  for (const [id,effects] of data.dropRefreshFixedIdentity) {
    const def=activeDefinition(data,id);
    if (!def || Object.entries(effects).some(([key,value])=>
      def.uniquePool?.[key]!==value || Object.hasOwn(def.intrinsicEffects??{},key)))
      throw new Error('追加装備の個性は既存の固有候補から引き継ぐ：'+id);
  }
}
