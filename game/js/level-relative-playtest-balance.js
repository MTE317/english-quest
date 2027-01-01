// Level-relative playtest: only independently reviewed placements.
// Keep this revision immutable for expeditions already underway.
export const LEVEL_RELATIVE_PLAYTEST_REVISION = 2;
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
    run.levelRelativePlaytestRevision===2?placementsV2:null;
  const site=placements?.[run.dungeonId];
  if(!site)return;
  for(const enemy of enemies) {
    const rule=site[enemy.monsterId];
    if(!rule||!enemy.bounty||enemy.rare)continue;
    scaleInitialEnemy(enemy,rule);
  }
}

// New arena battles only. Battle snapshots are restored as-is, never regenerated.
export function applyLevelRelativeArenaPlaytestBalance(run,enemies) {
  if(run.challenge!=='arena'||run.levelRelativePlaytestRevision!==2)return;
  const rules=arenaV2[run.arenaTier];
  if(!rules)return;
  for(const enemy of enemies) {
    const rule=rules[enemy.monsterId];
    if(rule&&enemy.boss&&!enemy.bounty&&!enemy.rare)scaleInitialEnemy(enemy,rule);
  }
}
