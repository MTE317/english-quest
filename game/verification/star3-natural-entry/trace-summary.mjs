// Phase 2, summarize observed attempts with explicitly separate counts for wins and losses.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const result={};
const ids=new Set();
const average=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const vitals=(rows,key,maxKey)=>{
 const sum=(entries,k)=>entries.reduce((n,v)=>n+v[k],0);
 return average(rows.map(r=>sum(r.before,key)/sum(r.before,maxKey)));
};
for(const file of process.argv.slice(2)){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 for(const [name,{runs}] of Object.entries(batch.results)){
  const all=result[name]??={cases:[],fights:[]};
  for(const [index,r] of runs.entries()){
   const seed=batch.seedStart+index;
   assert(!ids.has(name+':'+seed), 'duplicate traced run');
   ids.add(name+':'+seed);
   assert(Array.isArray(r.lateTrace),'missing --trace-entry');
   const district=r.lateTrace.filter(b=>b.site==='map3_drowned_quarter');
   const palace=r.lateTrace.filter(b=>b.site==='map3_ocean_palace');
   const map3=r.firstByMap.map3;
   all.cases.push({seed,battles:r.battles,gate:r.milestones[3]?.battle??null,palaceClear:r.milestones[4]?.battle??null,
    firstMap3:map3?.battle??null,startingJobs:map3?.party.map(m=>m.job)??[],
    firstLv:map3?.party.map(m=>m.lv)??[], firstReadyAP:map3?.party.map(m=>m.ap)??[],
    entrySkills:map3?.party.map(m=>m.equippedSkills)??[],
    districtTrips:new Set(district.map(b=>b.trip)).size, districtWipes:district.filter(b=>b.outcome==='lose').length,
    districtCleared:district.some(b=>b.outcome==='win'&&b.foes.some(e=>e.id==='map3_city_neris')),
    wardUses:r.economy.wardDistrict??{}, wardBrew:r.economy.brewDistrictWard??{},
    palaceWardUses:r.economy.wardPalace??{},palaceWardBrew:r.economy.brewPalaceWard??{},
    purchaseGold:-(r.economy.buyItems?.gold??0),endGold:r.final.gold,
    star5First:r.firstByStar[5]?.battle??null, star5FirstLv:r.firstByStar[5]?.party.map(m=>m.lv)??[],
    palaceFights:palace.length,palaceBossFought:palace.some(b=>b.foes.some(e=>e.id==='map3_palace_neptos')),
    endLevel:r.final.level, questions:r.asked,wipes:r.wipes,retreats:r.retreats});
   for(const b of r.lateTrace)all.fights.push({...b,seed});
  }
 }
}
for(const mode of Object.values(result)){
 const buckets={};
 for(const fight of mode.fights)(buckets[fight.site+':'+fight.floor]??=[]).push(fight);
 mode.floors=Object.fromEntries(Object.entries(buckets).sort().map(([key,rows])=>{
  const outs=Object.fromEntries([...new Set(rows.map(r=>r.outcome))].map(k=>[k,rows.filter(x=>x.outcome===k).length]));
  const losses=rows.filter(r=>r.outcome==='lose');
  const queued={};
  for(const r of rows)for(const [id,n] of Object.entries(r.queued))queued[id]=(queued[id]??0)+n;
  return [key,{outcomes:outs,attempts:rows.length,meanRounds:average(rows.map(r=>r.rounds)),meanQuestions:average(rows.map(r=>r.asked)),
   meanHpFraction:vitals(rows,'hp','maxHp'),meanMpFraction:vitals(rows,'mp','maxMp'),
   lossHpFraction:vitals(losses,'hp','maxHp'),lossMpFraction:vitals(losses,'mp','maxMp'),
   lostTeams:losses.map(r=>({seed:r.seed,battle:r.battle,enemies:r.foes.map(e=>e.id),rounds:r.rounds,
    hpFraction:vitals([r],'hp','maxHp'),mpFraction:vitals([r],'mp','maxMp'),livingEnemies:r.livingEnemies})),
   queued}];
 }));
 delete mode.fights;
}
console.log(JSON.stringify(result,null,2));
