// Metrics from complete synthetic campaigns only. Do not treat absent attempts as defeats.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const seen=new Set(), rows=[];
for(const file of process.argv.slice(2)){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 for(const [scenario,{runs}] of Object.entries(batch.results))for(const [i,run] of runs.entries()){
  const seed=batch.seedStart+i;
  const key=JSON.stringify([scenario,seed]);
  assert(!seen.has(key), 'duplicate scenario and seed: '+key);
  seen.add(key);
  const fights=id=>(run.lateTrace??[]).filter(x=>x.foes.some(e=>e.id===id));
  const orion=fights('map4_canopy_orion'), caeloth=fights('map4_canopy_caeloth');
  const won=xs=>xs.filter(x=>x.outcome==='win').length;
  rows.push({scenario,seed,battles:run.battles,questions:run.asked,gold:run.final.gold,level:run.final.level,
   wardDetours:run.caelothWardForages??0,wardUsed:run.economy.wardCaeloth??{},
   orionAttempts:orion.length,orionWins:won(orion),firstCaeloth:caeloth[0]?.battle??null,
   caelothAttempts:caeloth.length,caelothWins:won(caeloth),
   caelothIceLances:caeloth.reduce((sum,fight)=>sum+(fight.queued.black_mage_A02??0),0),
   caelothRounds:caeloth.map(x=>x.rounds),map5:run.firstByMap?.map5?.battle??null,star7:run.firstByStar?.['7']?.battle??null,
   bossOutcomes:caeloth.map(({battle,outcome,livingEnemies})=>[battle,outcome,livingEnemies])});
 }
}
assert(rows.length);
console.log(JSON.stringify(rows.sort((a,b)=>a.scenario.localeCompare(b.scenario)||a.seed-b.seed),null,2));
