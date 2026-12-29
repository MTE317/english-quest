// Fixed-generation RNG continuity with main b264c0f4 (#995).
// Former magic rewards shared the expedition stream with non-magic loot and
// encounters. Discard exactly their old draws, never material IDs/rewards.
// Only the new dedicated magic stream decides any current magic reward.
// The immutable old unique eligibility windows below have no reward amounts,
// probabilities, names or recipe information and are used only for draw counts.
const previousUniqueWindows = [
  [5,8,
    "map5_foundry_riol","map5_alloy_bruk","m04_007","map4_melt_volk",
    "map1_castle_wraith","map3_trench_moray","eq3_flame_demon","map5_trans_voltis",
    "map4_flame_ignel","map3_trench_nevra","map4_cloud_lumiel","map5_seal_shivra",
    "map3_trench_meruk","eq3_coolant_slime","map4_ridge_volten","map10_lumina",
    "map7_ratine","map10_mirek","cursed_idol","map11_hyrum"],
  [6,8,
    "map9_elyua","map11_galdira","map12_torg","map9_albar",
    "map5_core_vohld","map5_core_naxel","map11_gross","map4_sky_draen"],
  [7,8,
    "map9_varik","map7_solma","map6_shurei","map7_milache",
    "map13_tremo"],
  [8,8,
    "map8_garm"],
  [9,12,
    "map6_rivel","map6_seiran","map13_valein","map12_gairos",
    "map15_beligana","map15_axion","map10_elphine","map13_tonerio",
    "map14_ignia","map14_glacia","map14_tonia","map14_lumiard",
    "map16_noctalis","map10_tiel","map15_vila"],
  [10,12,
    "map7_kromil","map10_seivan","map15_verdona","map7_micolard",
    "map9_spinor","map9_argon","map16_galzea","map14_eldris",
    "map12_aerion","map11_centra","map6_dorgan"],
  [11,12,
    "map17_valgar","map18_zalvan","map18_dolve","map18_morgna",
    "map17_alegria","map20_xenova"],
  [12,12,
    "map18_zolmadia","map17_ilmera","map18_elmuda","map19_regva",
    "map20_ornesia","map20_arachno","map19_galvis","map17_fernard"],
];
const windowsByEnemy=new Map(previousUniqueWindows.flatMap(([lo,hi,...ids])=>ids.map(id=>[id,[lo,hi]])));
const previousBattleImprintRates=[.30,.48,.72,.95,1];
export function advancePreviousMagicBattleImprint(rng,role,multiplier){
  if(role<0)return;
  if(rng()<previousBattleImprintRates[role]*multiplier){
    rng(); // weighted former family pick
    if(role===4)rng(); // the former bounty second pick, independent
  }
}
export function advancePreviousMagicUnique(rng,star,enemies){
  const seen=new Set();
  for(const {id} of enemies){
    if(seen.has(id))continue;
    seen.add(id);
    const band=windowsByEnemy.get(id);
    if(band&&star>=band[0]&&star<=band[1])rng();
  }
}
export function advancePreviousMagicClearImprint(rng,multiplier){
  if(rng()<.50*multiplier)rng();
}
