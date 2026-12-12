// Reduce the raw campaign output to independently readable per-seed evidence.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const args=process.argv.slice(2);
assert(args.length>=1,'provide raw campaign outputs');
const relevant=new Set(['map1_well','map5_sealed_corridor','map5_sector_zero']);
const measure=(report)=>{
 const {equipmentAudit:arm,limit,perCase,seedStart,branchAudit,goalIds,results}=report;
 assert(['current','weight','refresh'].includes(arm)&&branchAudit);
 const rows=results.public80.runs.map((r,i)=>{
  const a=r.equipmentAudit, pa=r.publicAudit;
  const byBoss={};
  const battles=pa.bosses.map(b=>{
   const row=byBoss[b.id]??={site:b.site,attempts:0,wins:0};
   row.attempts++;row.wins+=Number(b.outcome==='win');
   const sum=(key)=>b.party.reduce((n,m)=>n+m[key],0);
   return {id:b.id,site:b.site,floor:b.floor,battle:b.battle,hp:sum('hp'),hpMax:sum('maxHp'),
    mp:sum('mp'),mpMax:sum('maxMp'),questions:b.questions,rounds:b.rounds,outcome:b.outcome};
  });
  const notable={};
  for(const b of battles)if(relevant.has(b.site))(notable[b.id]??=[]).push(b);
  const bossEntryGear=a.firstBossGear;
  return {seedIndex:seedStart+i,limit,actualBattles:r.battles,wins:r.wins,wipes:r.wipes,retreats:r.retreats,
   trips:r.trips,asked:r.asked,correct:r.correct,firstByMap:Object.fromEntries(Object.entries(r.firstByMap).map(([map,v])=>[map,v.battle])),
   firstByStar:Object.fromEntries(Object.entries(r.firstByStar).map(([star,v])=>[star,{battle:v.battle,site:v.site}])),
   firstRetained:a.firstRetained,firstEquipped:pa.firstUpdateByStar,firstRefreshedEquipped:a.firstRefreshedEquip,
   upgrades:a.upgrades,weightLimitedTownDecisions:a.weightDiffs.length,weightExamples:a.weightDiffs.slice(0,8),
   enhanceGold:-(r.economy.enhance?.gold??0),enhanceMaterials:a.spendByMaterial,
   byBoss,battles,notable,bossEntryGear,
   clearedRoute:Object.values(r.milestones).map(x=>[x.node,x.battle]),
   failedRoutes:r.route.filter(x=>x.failed).map(x=>[x.trip,x.target,x.failed])};
 });
 return {arm,limit,perCase,seedStart,goalIds,rows};
};
if(args.length===1){console.log(JSON.stringify(measure(JSON.parse(readFileSync(args[0],'utf8')))));process.exit(0);}
const grouped=new Map();
for(const path of args){
 const report=measure(JSON.parse(readFileSync(path,'utf8')));
 const previous=grouped.get(report.arm);
 if(previous){
  assert.deepEqual([report.limit,report.goalIds],[previous.limit,previous.goalIds]);
  previous.rows.push(...report.rows);
 } else grouped.set(report.arm,report);
}
const baseline=grouped.get('current');
assert(baseline&&grouped.size>1);
for(const report of grouped.values()){
 report.rows.sort((a,b)=>a.seedIndex-b.seedIndex);
 report.perCase=report.rows.length;
 report.seedStart=report.rows[0].seedIndex;
 const seeds=report.rows.map(r=>r.seedIndex);
 assert.equal(new Set(seeds).size,seeds.length,'duplicate seed');
 assert.deepEqual([report.limit,report.goalIds,seeds],[baseline.limit,baseline.goalIds,baseline.rows.map(r=>r.seedIndex)]);
}
grouped.delete('current');
console.log(JSON.stringify({baseline,comparison:[...grouped.values()]},null,2));
