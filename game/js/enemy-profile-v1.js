import {statPatches,elementPatches,statusPatches,formationPatches} from './enemy-profile-v1-data.js';

// New expeditions only. Keep the original placement table identity for gear/field rules.
export function applyEnemyProfile(enemy,star) {
  const key=enemy.monsterId+'@'+star;
  const stats=statPatches[key];
  if(stats) {
    Object.assign(enemy,stats);
    Object.assign(enemy.baseStats,stats);
    enemy.maxHp=enemy.hp;
  }
  if(elementPatches[key]) Object.assign(enemy,structuredClone(elementPatches[key]));
  if(statusPatches[key]) enemy.statusAffinity={...enemy.statusAffinity,...statusPatches[key]};
}

// Snapshot the same patterns for the initial draw, escape rerolls and save/resume.
export function applyFormationChanges(row) {
  if(row.strongExpansionRevision===1)return;
  const formation=row.worldEncounter?.formation;
  if(!formation||row.worldFixedEncounter) return;
  const change=formationPatches[row.dungeonId]?.find(c=>row.floor>=c.from&&row.floor<=c.to);
  if(!change) return;
  const patterns=formation.patterns.flatMap(p=>{
    if(!Object.hasOwn(change.weights,p.id)) return [p];
    const weight=change.weights[p.id];
    return weight>0?[{...p,weight}]:[];
  });
  patterns.push(...structuredClone(change.add));
  row.worldEncounter={...row.worldEncounter,formation:{...formation,patterns}};
}

const guards={
  map2_forest_king_gate:'map2_gate_bulk',
  map4_firmament_altar:'map4_canopy_orion',
  map5_ancient_city_heart:'map5_core_vertig',
};

// Run after site tactics and historical target corrections. Preserve Bulk's single-target basic.
export function limitGateAttacks(run,enemies) {
  const id=guards[run.dungeonId];
  if(!id||run.floor!==3) return;
  for(const enemy of enemies) {
    if(enemy.monsterId!==id||!enemy.boss||enemy.bounty||enemy.skillProfile?.version!==2) continue;
    enemy.limitSweepPerRound=true;
    enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>
      s.kind==='attack'&&(s.targets==='all'||s.targets>2)?{...s,targets:2}:s);
  }
}
