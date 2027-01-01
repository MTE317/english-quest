// Level-relative playtest: only independently reviewed placements.
// Keep this revision immutable for expeditions already underway.
export const LEVEL_RELATIVE_PLAYTEST_REVISION = 4;
const placementsV1 = {
  map1_valley: {
    map1_bounty_grimgar: [.978, .948],
  },
  map2_forest_king_gate: {
    thunderbird: [.8513999999999999, .8664, 3],
  },
  map8_ghost_inn: {
    map8_forno: [1.03, 1.087],
  },
  map3_seabreeze_cliffs: {
    map3_bounty_caelum: [.8, .801],
  },
  map3_surfsong_cave: {
    map3_bounty_caelum: [.8, .801],
  },
};

const placementsV2 = {
  ...placementsV1,
  map5_central_elevator: {
    map5_bounty_voldrant: [.80, .75],
  },
  map5_corrosion_lab: {
    map5_bounty_asmod: [.90, .95, 2],
  },
};
const arenaV2 = {
  champion_arena_4: {champion_trial_v1_4: [.85, .87, 2]},
  champion_arena_5: {champion_trial_v1_5: [.80, .82, 2]},
  champion_arena_6: {champion_trial_v1_6: [.76, .77, 2]},
  job_arena_4: {job_trial_v2_4: [.76, .77, 2]},
  job_arena_5: {job_trial_v2_5: [.80, .82, 2]},
};

// ★7–9 only. Paired same-level comparisons, independent seeds and actual
// consecutive expeditions; old revisions retain their exact prior values.
const placementsV3 = {
  ...placementsV2,
  map9_pirate_haven: {map9_reivo: [.90, .80]},
  map16_inverted_mesa: {map16_gargano: [.90, .80]},
};
const fieldV3 = {
  map12_titan_village: {map12_gairos: [.82, .65]},
  map14_radiant_gallery: {map14_lumiard: [.90, .80]},
  map15_automaton_works: {map15_axion: [.95, .88]},
  map15_earth_forge: {map15_zorken: [.90, .80]},
  map15_mutant_waste: {map15_carva: [.82, .65]},
};
const arenaV3 = {
  ...arenaV2,
  champion_arena_7: {champion_trial_v1_7: [.90, .80]},
  champion_arena_8: {champion_trial_v1_8: [.82, .65, 2]},
};

// ★10–12: individually validated fixed encounters, one optional bounty,
// and champion trials. All existing revisions remain pinned.
const placementsV4 = {
  ...placementsV3,
  map13_eternal_gap: {map13_orvas: [0.9,0.8]},
};
const fieldV4 = {
  ...fieldV3,
  map12_dragon_peak: {map12_aerion: [0.9,0.8]},
  map6_ice_arena: {map6_dorgan: [0.82,0.65]},
  map9_spear_hall: {map9_spinor: [0.86,0.72]},
  map20_void_core: {map20_ornesia: [0.95,0.9]},
  map17_wild_plains: {map17_valgar: [0.9,0.8]},
  map11_genesis_chamber: {map11_centra: [0.82,0.65]},
  map15_crimson_kiln: {map15_ignelard: [0.86,0.72]},
  map14_forbidden_vault: {map14_eldris: [0.9,0.8]},
  map18_end_sanctum: {map18_elmuda: [0.9,0.8]},
};
const arenaV4 = {
  ...arenaV3,
  champion_arena_10: {champion_trial_v1_10: [0.82,0.65]},
  champion_arena_11: {champion_trial_v1_11: [0.82,0.65]},
  champion_arena_12: {champion_trial_v1_12: [0.9,0.8]},
};

function scaleInitialEnemy(enemy,[hp,atk,actions]) {
  enemy.hp=enemy.maxHp=Math.max(1,Math.round(enemy.maxHp*hp));
  enemy.str=Math.max(1,Math.round(enemy.str*atk));
  enemy.mag=Math.max(1,Math.round(enemy.mag*atk));
  if(enemy.baseStats)Object.assign(enemy.baseStats,{hp:enemy.maxHp,str:enemy.str,mag:enemy.mag});
  if(actions!==undefined)enemy.actionCount=actions;
}

// Only newly offered optional bounties (and the matching catalog preview).
// The offer is saved after this adjustment. Challenge uses the saved enemy
// snapshot, so neither resume nor entering the fight scales it a second time.
export function applyLevelRelativePlaytestBalance(run,enemies) {
  if(run.training)return;
  const placements=run.levelRelativePlaytestRevision===1?placementsV1:
    run.levelRelativePlaytestRevision===2?placementsV2:
    run.levelRelativePlaytestRevision===3?placementsV3:
    run.levelRelativePlaytestRevision===4?placementsV4:null;
  const site=placements?.[run.dungeonId];
  if(!site)return;
  for(const enemy of enemies) {
    const rule=site[enemy.monsterId];
    if(!rule||!enemy.bounty||enemy.rare)continue;
    scaleInitialEnemy(enemy,rule);
  }
}

// Fresh fixed boss encounters only; no ordinary enemies, escorts, optional
// bounties, rare species, training, saved offers or existing battle snapshots.
export function applyLevelRelativeFieldPlaytestBalance(run,enemies) {
  if(run.training)return;
  const revision=run.levelRelativePlaytestRevision;
  const site=(revision===3?fieldV3:revision===4?fieldV4:null)?.[run.dungeonId];
  if(!site)return;
  for(const enemy of enemies) {
    const rule=site[enemy.monsterId];
    if(rule&&enemy.boss&&!enemy.bounty&&!enemy.rare)scaleInitialEnemy(enemy,rule);
  }
}

// New arena battles only. Battle snapshots are restored as-is, never regenerated.
export function applyLevelRelativeArenaPlaytestBalance(run,enemies) {
  if(run.challenge!=='arena')return;
  const revision=run.levelRelativePlaytestRevision;
  const rules=(revision===2?arenaV2:revision===3?arenaV3:revision===4?arenaV4:null)?.[run.arenaTier];
  if(!rules)return;
  for(const enemy of enemies) {
    const rule=rules[enemy.monsterId];
    if(rule&&enemy.boss&&!enemy.bounty&&!enemy.rare)scaleInitialEnemy(enemy,rule);
  }
}
