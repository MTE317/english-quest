// Distinguish MAP5 arrival, ★7, the midboss and the final boss. Pair by seed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rows=[];
const seen=new Set();
for(const file of process.argv.slice(2)){
 const b=JSON.parse(readFileSync(file,'utf8'));
 for(const [scenario,{runs}] of Object.entries(b.results))for(const [i,r] of runs.entries()){
  const seed=b.seedStart+i, key=JSON.stringify([scenario,b.limit,seed]);
  assert(!seen.has(key),'duplicate input: '+key);
  seen.add(key);
  const fate=(site,floor)=>[...(r.lateTrace??[])].filter(x=>x.site===site&&x.floor===floor);
  const firstWin=fights=>fights.find(x=>x.outcome==='win')?.battle??null;
  const caeloth=fate('map4_firmament_altar',6), orthez=fate('map5_sector_zero',5), final=fate('map5_sector_zero',10);
  const expeditions=r.trips;
  rows.push({scenario,limit:b.limit,seed,questions:r.asked,battles:r.battles,expeditions,
   wipes:r.wipes,retreats:r.retreats,firstCaelothWin:firstWin(caeloth),caelothAttempts:caeloth.length,
   map5:r.firstByMap?.map5?.battle??null,star7:r.firstByStar?.[7]?.battle??null,
   firstOrthezWin:firstWin(orthez),orthezAttempts:orthez.length,firstFinalWin:firstWin(final),finalAttempts:final.length,
   summary:r.final&&{gold:r.final.gold,rank:r.final.rank,fame:r.final.fame,level:r.final.level,stocks:r.final.stock},
   thresholds:r.bestiary?.byThreshold??[],rankAt:r.visitedRanks??{}});
 }
}
assert(rows.length,'no comparable campaign inputs');
console.log(JSON.stringify(rows.sort((a,b)=>a.scenario.localeCompare(b.scenario)||a.limit-b.limit||a.seed-b.seed),null,2));
