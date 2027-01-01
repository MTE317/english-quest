// Level-relative playtest: only independently reviewed placements.
// Keep this revision immutable for expeditions already underway.
import {currentEncounterRole} from './enemy-placement-role.js';

export const LEVEL_RELATIVE_PLAYTEST_REVISION = 5;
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
    [4,5].includes(run.levelRelativePlaytestRevision)?placementsV4:null;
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
  const site=(revision===3?fieldV3:[4,5].includes(revision)?fieldV4:null)?.[run.dungeonId];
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
  const rules=(revision===2?arenaV2:revision===3?arenaV3:[4,5].includes(revision)?arenaV4:null)?.[run.arenaTier];
  if(!rules)return;
  for(const enemy of enemies) {
    const rule=rules[enemy.monsterId];
    if(rule&&enemy.boss&&!enemy.bounty&&!enemy.rare)scaleInitialEnemy(enemy,rule);
  }
}


// ★1 STEP5 (2027-01-02): the reviewed, per-monster final candidates.
// Site + encounter kind + role constrain changes to the intended placement.
// Rules are relative to the fully generated revision-4 enemy, not the master
// stats; position, level, discovery, reward, resistance and escorts stay as-is.
const star1Step5 = {
  map1_strong_001: {
    sites:['map1_grassland'],kind:'field',role:'strong',
    hp:2.15,str:3.7,mag:3.7,actions:2,basicPower:1.02,releasePower:2,
    promote:['thunder','earth'],addWeak:['pierce'],
  },
  map1_strong_002: {
    sites:['map1_well'],kind:'field',role:'strong',
    hp:2.1,str:3.6,mag:3.6,actions:2,basicPower:.92,releasePower:1.85,
    promote:['slash','fire'],
  },
  map1_strong_003: {
    sites:['map1_woods'],kind:'field',role:'strong',
    hp:1.95,str:2.85,mag:2.85,actions:2,basicPower:.86,
    skillPower:{map1_strong_003_skill1:1.35},promote:['pierce'],
  },
  map1_strong_004: {
    sites:['map1_old_road'],kind:'field',role:'strong',
    hp:1.5,str:3.1,mag:3.1,actions:2,basicPower:.98,releasePower:1.95,
    promote:['ice','wind'],addWeak:['pierce'],
  },
  map1_hill_crown_florula: {
    sites:['map1_hill'],kind:'field',role:'strong',
    hp:1.08,skillPower:{map1_hill_crown_florula_seed:1.1,map1_hill_crown_florula_bloom:.98},
  },
  map1_old_road_knight: {
    sites:['map1_old_road'],kind:'fixed',role:'boss',
    hp:.94,power:.88,skillPower:{map1_old_road_knight_crush:1.38},
  },
  map1_bounty_almiraj: {
    sites:['map1_grassland','map1_woods'],kind:'bounty',role:'bounty',
    hp:.9,power:.99,promote:['pierce'],
  },
  map1_bounty_oberon: {
    sites:['map1_hill','map1_field'],kind:'bounty',role:'bounty',
    hp:.95,power:.86,
  },
};

function applyStar1Step5Rule(enemy,rule) {
  for(const key of ['hp','str','mag']) {
    if(rule[key]===undefined)continue;
    const value=Math.max(1,Math.round((key==='hp'?enemy.maxHp:enemy[key])*rule[key]));
    if(key==='hp')enemy.hp=enemy.maxHp=value;
    else enemy[key]=value;
    if(enemy.baseStats)enemy.baseStats[key]=value;
  }
  if(rule.actions!==undefined)enemy.actionCount=rule.actions;
  // Replace arrays (makeEnemy initially points to the master affinity arrays).
  for(const element of rule.promote??[]) {
    if(!enemy.weak?.includes(element))continue;
    enemy.weak=enemy.weak.filter(id=>id!==element);
    enemy.strongWeak=[...new Set([...(enemy.strongWeak??[]),element])];
  }
  for(const element of rule.addWeak??[]) {
    if(enemy.resist?.includes(element)||enemy.immune?.includes(element)||enemy.strongWeak?.includes(element))continue;
    enemy.weak=[...new Set([...(enemy.weak??[]),element])];
  }
  if(enemy.skillProfile)enemy.skillProfile={...enemy.skillProfile,skills:(enemy.skillProfile.skills??[]).map(skill=>{
    let power=skill.power;
    if(typeof power==='number'&&power>0&&['attack','charge'].includes(skill.kind)) {
      if(rule.power!==undefined)power=Math.round(power*rule.power*100)/100;
      if(rule.basicPower!==undefined&&skill.basic)power=rule.basicPower;
      if(rule.releasePower!==undefined&&skill.releaseOf)power=rule.releasePower;
    }
    if(rule.skillPower?.[skill.id]!==undefined)power=rule.skillPower[skill.id];
    return power===skill.power?skill:{...skill,power};
  })};
}

// Call only on freshly generated enemies (before capturing an offer/retry or
// battle snapshot). Catalog previews use the same rule at the same scope.
export function applyLevelRelativeStar1PlaytestBalance(data,run,enemies,kind) {
  if(run.levelRelativePlaytestRevision!==5||run.training||run.challenge||
     data.dungeons.get(run.dungeonId)?.rank!==1)return;
  for(const enemy of enemies) {
    const rule=star1Step5[enemy.monsterId];
    if(!rule||enemy.rare||enemy.redesignDerived||rule.kind!==kind||
       !rule.sites.includes(run.dungeonId)||currentEncounterRole(data,enemy)!==rule.role||
       (kind==='bounty'?!enemy.bounty:enemy.bounty)||
       (kind==='fixed'?!enemy.boss:enemy.boss))continue;
    applyStar1Step5Rule(enemy,rule);
  }
}
