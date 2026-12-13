// Revisions change only specified enemy stats at the destination star.
// Keep old revisions loadable for already-started expeditions.
import assert from 'node:assert/strict';
import {installEncounterStatPreview,pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
export const mutable=['hp','str','mag','def','res','spd','mp'];

export function liveStats(data){
  const pin={};
  pinEnemyStatPreview(data,pin);
  return encounterStatsForRun(data,pin);
}

export function applyCandidates(live,stars) {
  const baseline=liveStats(live);
  const configs=Array.from(live.encounterStatPreview.revisions,([key,rows])=>{
    const [star,revision]=key.split(':').map(Number);
    return {star,revision,profiles:Object.fromEntries(rows),enabled:live.encounterStatPreview.active[star]===revision};
  });
  const decisions=[];
  for (const [starKey,patches] of Object.entries(stars)) {
    const star=Number(starKey);
    assert(Number.isInteger(star)&&star>=1&&star<=7);
    assert(Object.keys(patches).length>0);
    const active=configs.find(c=>c.star===star&&c.enabled);
    const profiles={...active?.profiles};
    const revision=Math.max(0,...configs.filter(c=>c.star===star).map(c=>c.revision))+1;
    for(const [id,patch] of Object.entries(patches)) {
      const before=baseline.encounterStatsByStar?.get(star)?.get(id)??baseline.monsters.get(id)?.fixedStats;
      assert(before,`Missing fixed baseline: ★${star} ${id}`);
      const fields=Object.keys(patch);
      assert(fields.length&&fields.every(k=>mutable.includes(k)&&Number.isSafeInteger(patch[k])&&patch[k]>=1),`Forbidden or invalid stat patch: ★${star} ${id}`);
      assert(fields.some(k=>patch[k]!==before[k]),`No-op stat patch: ★${star} ${id}`);
      const after={...before,...patch};
      profiles[id]=after;
      decisions.push({star,id,before,after,fields,revision});
    }
    if(active)active.enabled=false;
    configs.push({star,revision,enabled:true,profiles});
  }
  return {data:installEncounterStatPreview({...live},configs),configs,decisions};
}
