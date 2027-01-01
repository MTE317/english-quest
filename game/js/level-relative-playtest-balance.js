// STEP8 level-relative playtest: only independently reviewed placements.
// Keep this revision immutable for expeditions already underway.
export const LEVEL_RELATIVE_PLAYTEST_REVISION = 1;
const placements = {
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

// Only newly offered optional bounties (and the matching catalog preview).
// The offer is saved after this adjustment. Challenge uses the saved enemy
// snapshot, so neither resume nor entering the fight scales it a second time.
export function applyLevelRelativePlaytestBalance(run,enemies) {
  if(run.levelRelativePlaytestRevision!==LEVEL_RELATIVE_PLAYTEST_REVISION||run.training)return;
  const site=placements[run.dungeonId];
  if(!site)return;
  for(const enemy of enemies) {
    const rule=site[enemy.monsterId];
    if(!rule||!enemy.bounty||enemy.rare)continue;
    const [hp,atk,actions]=rule;
    enemy.hp=enemy.maxHp=Math.max(1,Math.round(enemy.maxHp*hp));
    enemy.str=Math.max(1,Math.round(enemy.str*atk));
    enemy.mag=Math.max(1,Math.round(enemy.mag*atk));
    if(enemy.baseStats)Object.assign(enemy.baseStats,{hp:enemy.maxHp,str:enemy.str,mag:enemy.mag});
    if(actions!==undefined)enemy.actionCount=actions;
  }
}
