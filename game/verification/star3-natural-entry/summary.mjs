// Aggregate traced episodes without silently dropping attempts that never reached a milestone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const episodes = new Map();
for (const file of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  for (const [name, {runs}] of Object.entries(data.results)) {
    for (const [i, run] of runs.entries()) {
      const seed = data.seedStart + i;
      const key = name + ':' + seed;
      assert(!episodes.has(key), 'duplicate episode ' + key);
      assert(run.firstByStar && run.firstByMap && run.firstReferenceBoss, 'run requires --trace-entry');
      episodes.set(key, {name, seed, run});
    }
  }
}
assert(episodes.size > 0, 'Supply at least one trace JSON');
const median = xs => {
  const v = [...xs].sort((a,b) => a-b);
  return v.length ? (v[Math.floor((v.length-1)/2)] + v[Math.floor(v.length/2)])/2 : null;
};
const pack = x => x ? {
  battle:x.battle, site:x.site, floor:x.floor, enemies:x.foes,
  trips:x.trips, questions:x.questions, correct:x.correct, wipes:x.wipes, retreats:x.retreats,
  gold:x.gold, rank:x.rank, partyLevels:x.party.map(m=>m.lv), availableAp:x.party.map(m=>m.ap),
  learnedSkills:x.party.map(m=>Object.keys(m.learned).length),
  equippedSkills:x.party.map(m=>Object.keys(m.equippedSkills).length),
  weapons:x.party.map(m=>m.equipment.weapon ?? null),
  matchingStarGear:x.party.reduce((n,m)=>n+Object.values(m.equipment).filter(item=>item.star>=x.star).length,0),
} : null;
const records = [...episodes.values()].map(({name,seed,run}) => ({
  name, seed, battles:run.battles, censor:run.censor,
  star3:pack(run.firstByStar[3]), gateBoss:pack(run.firstReferenceBoss.map2_forest_king_gate),
  bulk:run.gateBattles.find(b=>b.foes.includes('map2_gate_bulk'))??null,
  gateClear:run.milestones[3]?.battle??null, map3:pack(run.firstByMap.map3),
  star4:pack(run.firstByStar[4]),
}));
const groups = Object.fromEntries([...new Set(records.map(x=>x.name))].map(name=>{
  const cohort=records.filter(x=>x.name===name);
  const scalars=['battle','trips','questions','correct','wipes','retreats','gold','matchingStarGear'];
  const summed=key=>{
    const xs=cohort.flatMap(x=>x[key]?[x[key]]:[]);
    return {arrived:xs.length, attempts:cohort.length, median:Object.fromEntries(scalars.map(k=>[k,median(xs.map(x=>x[k]))])),
      medianPartyLevel:median(xs.map(x=>median(x.partyLevels))),
      medianReadyAp:median(xs.map(x=>median(x.availableAp)))};
  };
  return [name,{reached:{star3:summed('star3'),gateBoss:summed('gateBoss'),map3:summed('map3'),star4:summed('star4')},
    gateClears:cohort.filter(x=>x.gateClear!==null).length,totalBattles:cohort.reduce((n,x)=>n+x.battles,0)}];
}));
console.log(JSON.stringify({groups,records},null,2));
