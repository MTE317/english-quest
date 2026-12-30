// Allowlist of the 34 imprint and 74 unique material IDs from the previously
// released catalog, base b264c0f45ad07fbcf770f4a0c3f8dc019eba07f0.
// Retention in saved inventories only. Never register them as new materials,
// recipes, drop sources or sellable stock. Current registered IDs still win.
export const PRIOR_MAGIC_MATERIAL_IDS=Object.freeze([
  "ms_imprint_bless","ms_imprint_curse","ms_imprint_element_blunt","ms_imprint_element_dark",
  "ms_imprint_element_earth","ms_imprint_element_fire","ms_imprint_element_ice","ms_imprint_element_light",
  "ms_imprint_element_pierce","ms_imprint_element_slash","ms_imprint_element_thunder","ms_imprint_element_water",
  "ms_imprint_element_wind","ms_imprint_guard","ms_imprint_race_aberration","ms_imprint_race_amorphous",
  "ms_imprint_race_aquatic","ms_imprint_race_beast","ms_imprint_race_bird","ms_imprint_race_demon",
  "ms_imprint_race_divine_beast","ms_imprint_race_dragon","ms_imprint_race_fairy","ms_imprint_race_ghost",
  "ms_imprint_race_giant","ms_imprint_race_golem","ms_imprint_race_humanoid","ms_imprint_race_insect",
  "ms_imprint_race_machine","ms_imprint_race_plant","ms_imprint_race_spirit","ms_imprint_race_undead",
  "ms_imprint_spell","ms_imprint_warrior","ms_unique_high_map10_elphine","ms_unique_high_map10_seivan",
  "ms_unique_high_map10_tiel","ms_unique_high_map11_centra","ms_unique_high_map12_aerion","ms_unique_high_map12_gairos",
  "ms_unique_high_map13_tonerio","ms_unique_high_map13_valein","ms_unique_high_map14_eldris","ms_unique_high_map14_glacia",
  "ms_unique_high_map14_ignia","ms_unique_high_map14_lumiard","ms_unique_high_map14_tonia","ms_unique_high_map15_axion",
  "ms_unique_high_map15_beligana","ms_unique_high_map15_verdona","ms_unique_high_map15_vila","ms_unique_high_map16_galzea",
  "ms_unique_high_map16_noctalis","ms_unique_high_map17_alegria","ms_unique_high_map17_fernard","ms_unique_high_map17_ilmera",
  "ms_unique_high_map17_valgar","ms_unique_high_map18_dolve","ms_unique_high_map18_elmuda","ms_unique_high_map18_morgna",
  "ms_unique_high_map18_zalvan","ms_unique_high_map18_zolmadia","ms_unique_high_map19_galvis","ms_unique_high_map19_regva",
  "ms_unique_high_map20_arachno","ms_unique_high_map20_ornesia","ms_unique_high_map20_xenova","ms_unique_high_map6_dorgan",
  "ms_unique_high_map6_rivel","ms_unique_high_map6_seiran","ms_unique_high_map7_kromil","ms_unique_high_map7_micolard",
  "ms_unique_high_map9_argon","ms_unique_high_map9_spinor","ms_unique_mid_cursed_idol","ms_unique_mid_eq3_coolant_slime",
  "ms_unique_mid_eq3_flame_demon","ms_unique_mid_m04_007","ms_unique_mid_map10_lumina","ms_unique_mid_map10_mirek",
  "ms_unique_mid_map11_galdira","ms_unique_mid_map11_gross","ms_unique_mid_map11_hyrum","ms_unique_mid_map12_torg",
  "ms_unique_mid_map13_tremo","ms_unique_mid_map1_castle_wraith","ms_unique_mid_map3_trench_meruk","ms_unique_mid_map3_trench_moray",
  "ms_unique_mid_map3_trench_nevra","ms_unique_mid_map4_cloud_lumiel","ms_unique_mid_map4_flame_ignel","ms_unique_mid_map4_melt_volk",
  "ms_unique_mid_map4_ridge_volten","ms_unique_mid_map4_sky_draen","ms_unique_mid_map5_alloy_bruk","ms_unique_mid_map5_core_naxel",
  "ms_unique_mid_map5_core_vohld","ms_unique_mid_map5_foundry_riol","ms_unique_mid_map5_seal_shivra","ms_unique_mid_map5_trans_voltis",
  "ms_unique_mid_map6_shurei","ms_unique_mid_map7_milache","ms_unique_mid_map7_ratine","ms_unique_mid_map7_solma",
  // D案で廃止された既存の下級固有素材（所持数のみ維持）。
  "ms_unique_low_eq3_moon_guard",
  "ms_unique_mid_map8_garm","ms_unique_mid_map9_albar","ms_unique_mid_map9_elyua","ms_unique_mid_map9_varik",
]);
const priorIds=new Set(PRIOR_MAGIC_MATERIAL_IDS);
// Existing saves retain their stock without registering it as obtainable or spendable.
for(const grade of ['low','mid','high']){
  priorIds.add('exploration_crystal_'+grade);
  priorIds.add('star_luck_'+grade);
}
export const priorMagicMaterialId=id=>priorIds.has(id);
