// Account for resources at the same horizon; never equate a generated item with a retained item.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rows=[], seen=new Set();
function named(r){
 if(!r.namedLoot)return null;
 const key=drop=>JSON.stringify([drop.trip,drop.uid,drop.id]);
 const carried=new Set(r.namedLoot.retained.map(key));
 const counts={};
 for(const x of r.namedLoot.drops){
  const row=counts[x.id]??={found:0,carried:0};
  row.found++;
  if(carried.has(key(x)))row.carried++;
 }
 return counts;
}
for(const file of process.argv.slice(2)){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 for(const [scenario,{rate,hours,runs}] of Object.entries(batch.results))for(const [i,r] of runs.entries()){
  const seed=batch.seedStart+i,key=JSON.stringify([scenario,batch.limit,seed]);
  assert(!seen.has(key),'duplicate campaign '+key);seen.add(key);
  const end=r.final,econ=r.economy;
  const total=(field,activities)=>activities.reduce((n,x)=>n+(econ[x]?.[field]??0),0);
  rows.push({scenario,seed,rate,diaryHoursPerModelDay:hours,horizon:batch.limit,battles:r.battles,questions:r.asked,
   trips:r.trips,retreats:r.retreats,wipes:r.wipes,
   map5:r.firstByMap?.map5?.battle??null,star7:r.firstByStar?.[7]?.battle??null,cleared:r.milestones?.[7]?.battle??null,
   finalAttempts:(r.lateTrace??[]).filter(f=>f.foes.some(e=>e.id==='map5_null_azravel')).length,
   purchasedItemsG:-total('gold',['buyItems']),upgradeG:-total('gold',['enhance']),
   rerollG:-total('gold',['enchant','reroll']),saleG:total('gold',['sellGear']),
   stonesFromStudy:total('stone',['study']),stonesFromSalvage:total('stone',['dismantle']),
   stonesSpent:-total('stone',['enhance']),powderSpent:-total('powder',['enchant','reroll']),
   gold:end.gold,stock:end.stock,weaponEnhancements:end.enhanced,weapons:end.weapons,
   diaryHours:end.diaryHours,diaryDraws:end.diaryDraws,
   fame:end.fame,rank:end.rank,netAP:end.ap,retainedNamed:named(r)});
 }
}
assert(rows.length);
console.log(JSON.stringify(rows.sort((a,b)=>a.seed-b.seed||a.scenario.localeCompare(b.scenario)),null,2));
