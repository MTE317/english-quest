// Campaign-level agreement: successful arrivals count once; battle attempts are a separate table.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const batches=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')));
const groups=new Map();
const median=xs=>{
 const values=[...xs].sort((a,b)=>a-b);
 if(!values.length)return null;
 return (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2;
};
for(const batch of batches){
 for(const [name,{runs}] of Object.entries(batch.results)){
  const group=groups.get(name)??{name,seeds:{},horizon:batch.limit};
  assert.equal(group.horizon,batch.limit,'different horizons in same group');
  runs.forEach((run,index)=>{
   const seed=batch.seedStart+index;
   assert(!group.seeds[seed],'duplicate seed');
   assert(Array.isArray(run.lateTrace),'lateTrace is unavailable');
   const rounds=floor=>run.lateTrace.filter(b=>b.site==='map3_ocean_palace'&&b.floor===floor).map(b=>b.outcome);
   const resources=object=>Object.values(object??{}).reduce((x,y)=>x+y,0);
   group.seeds[seed]={
    played:run.battles,wipes:run.wipes,retreats:run.retreats,questions:run.asked,
    reachedDistrict:run.firstByStar?.[4]?.battle??null,
    districtClear:run.lateTrace.find(b=>b.site==='map3_drowned_quarter'&&b.floor===6&&b.outcome==='win')?.battle??null,
    triton:rounds(3),neptos:rounds(6),
    palaceClear:run.milestones[4]?.battle??null,
    palaceClearQuestions:run.milestones[4]?.beforeTown?.questions??null,
    palaceClearLevel:run.milestones[4]?.beforeTown?.level??null,
    star5First:run.firstByStar?.[5]?.battle??null,
    star5Level:run.firstByStar?.[5]?.party?.[0]?.lv??null,
    star5Reference:run.milestones[5]?.battle??null,
    star6First:run.firstByStar?.[6]?.battle??null,
    shopGold:-(run.economy.buyItems?.gold??0),
    wardGold:-(run.economy.brewDistrictWard?.gold??0)-(run.economy.brewPalaceWard?.gold??0),
    darkWardUsed:resources(Object.fromEntries(Object.entries(run.economy.wardDistrict??{}).filter(([id])=>id.startsWith('resist_dark_')))),
    waterWardUsed:resources(Object.fromEntries(Object.entries(run.economy.wardPalace??{}).filter(([id])=>id.startsWith('resist_water_')))),
    gold:run.final.gold,
    finalLevel:run.final.level,
   };
  });
  groups.set(name,group);
 }
}
assert(groups.size,'no results to summarize');
const list=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(g=>{
 const rows=Object.values(g.seeds);
 const sum=k=>rows.reduce((n,r)=>n+r[k],0);
 const count=k=>rows.filter(r=>r[k]!==null).length;
 const fights=k=>{
  const attempts=rows.flatMap(r=>r[k]);
  return {attempts:attempts.length,wins:attempts.filter(x=>x==='win').length,losses:attempts.filter(x=>x==='lose').length};
 };
 return {...g,series:rows.length,totalFights:sum('played'),wipes:sum('wipes'),
  clearedDistrict:count('districtClear'),triton:fights('triton'),neptos:fights('neptos'),reachedNeptos:rows.filter(r=>r.neptos.length).length,
  clearedPalace:count('palaceClear'),reachedStar5:count('star5First'),clearedStar5:count('star5Reference'),reachedStar6:count('star6First'),
  darkWardSeries:rows.filter(r=>r.darkWardUsed>0).length, waterWardSeries:rows.filter(r=>r.waterWardUsed>0).length,
  medians:Object.fromEntries(['palaceClear','palaceClearQuestions','palaceClearLevel','star5First','star5Level','shopGold','wardGold','gold','finalLevel'].map(k=>[k,median(rows.flatMap(r=>r[k]===null?[]:[r[k]]))])),
 };
});
console.log(JSON.stringify(list,null,2));
