// Report actual earned growth and repeat attempts separately from distinct series.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rows=new Map();
const sites=['map4_thundercrest','map4_firmament_altar','map5_sector_zero'];
const avg=xs=>xs.length?+(xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(2):null;
const ratio=(people,k,maxK)=>{
 const s=key=>people.reduce((n,p)=>n+p[key],0);
 return s(k)/s(maxK);
};
for(const file of process.argv.slice(2)){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 for(const [variant,{runs}] of Object.entries(batch.results)){
  const samples=rows.get(variant)??[];
  runs.forEach((r,i)=>{
   const seed=batch.seedStart+i;
   assert(!samples.some(x=>x.seed===seed), 'duplicate seed in '+variant);
   samples.push({seed,r,horizon:batch.limit});
  });
  rows.set(variant,samples);
 }
}
assert(rows.size,'no data');
const output={};
for(const [variant,samples] of rows){
 const report={horizon:samples[0].horizon,n:samples.length,sites:{},runs:[]};
 assert(samples.every(x=>x.horizon===report.horizon),'mixing horizons');
 for(const site of sites){
  const byFloor={};
  const played=samples.flatMap(({seed,r})=>(r.lateTrace??[]).filter(b=>b.site===site).map(f=>({...f,seed})));
  for(const b of played)(byFloor[b.floor]??=[]).push(b);
  report.sites[site]=Object.fromEntries(Object.entries(byFloor).map(([floor,battles])=>{
   const wins=battles.filter(b=>b.outcome==='win'), defeats=battles.filter(b=>b.outcome==='lose');
   const earned=key=>avg(wins.filter(b=>b.growth?.length).map(b=>avg(b.growth.map(g=>g[key]))));
   const fraction=(list,key,maxKey)=>avg(list.map(b=>ratio(b.before,key,maxKey)*100));
   return [floor,{attempts:battles.length,wins:wins.length,losses:defeats.length,series:new Set(battles.map(b=>b.seed)).size,
    roundsWin:avg(wins.map(b=>b.rounds)),roundsLoss:avg(defeats.map(b=>b.rounds)),
    meanQuestions:avg(battles.map(b=>b.asked)),hpBeforeLoss:fraction(defeats,'hp','maxHp'),mpBeforeLoss:fraction(defeats,'mp','maxMp'),
    actualXpPerMemberPerWin:earned('xp'),actualApPerMemberPerWin:earned('ap'),
    earnedGoldPerWin:avg(wins.filter(b=>b.lootGold!==undefined).map(b=>b.lootGold))}];
  }));
 }
 const stage=(r,k)=>{
  const x=r.firstByStar[k];
  return x?{battle:x.battle,site:x.site,questions:x.questions,memberLevels:x.party.map(m=>m.lv),ap:x.party.map(m=>m.ap),
   equipmentAtOrAboveStar:x.party.reduce((n,m)=>n+Object.values(m.equipment).filter(i=>i.star>=k).length,0)}:null;
 };
 for(const {seed,r} of samples){
  report.runs.push({seed,played:r.battles,wipes:r.wipes,rank:r.final.rank,endingLv:r.final.level,
   endingGold:r.final.gold,endingAp:r.final.ap,star5:stage(r,5),star6:stage(r,6),star7:stage(r,7),
   ridgeCleared:r.milestones[5]?.battle??null, altarCleared:r.milestones[6]?.battle??null,
   finalCleared:r.milestones[7]?.battle??null,
   wardUses:Object.fromEntries(Object.entries(r.economy.wardRidge??{}).filter(([id])=>id.startsWith('resist_thunder_'))),
   wardGold:-(r.economy.brewRidgeWard?.gold??0)});
 }
 output[variant]=report;
}
console.log(JSON.stringify(output,null,2));
