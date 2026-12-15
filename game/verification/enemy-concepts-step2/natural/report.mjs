// Read uploaded GitHub campaign artifacts without mixing paired lanes.
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const args=process.argv.slice(2);
assert(args.length,'usage: node natural/report.mjs <artifact dir> [more directories]');
function* walk(dir){
 for(const f of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.join(dir,f.name);
  if(f.isDirectory())yield*walk(p);
  else if(p.endsWith('.json.gz'))yield p;
 }
}
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const q=(xs,p)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]:null;
const avg=xs=>xs.length?Math.round(sum(xs)*100/xs.length)/100:null;
const summary=xs=>({count:xs.length,mean:avg(xs),median:q(xs,.5),p90:q(xs,.9)});
const count=(rows,key)=>Object.fromEntries([...new Map(rows.map(x=>[key(x),0])).keys()].sort().map(k=>[k,rows.filter(x=>key(x)===k).length]));
const pct=(a,b)=>b?Math.round(10000*a/b)/100:null;
const rows=[];
for(const dir of args)for(const file of walk(dir)){
 const d=JSON.parse(gunzipSync(fs.readFileSync(file)));
 for(const [profile,{rate,runs}] of Object.entries(d.results)){
  for(const a of runs){
   const obs=a.eq683;
   assert(obs?.arm&&a.naturalAcceptance&&a.economyStep4,'wrong input '+file);
   if(d.limit<300)continue;
   rows.push({profile,rate,arm:obs.arm,seed:a.seedIndex,commit:d.commit,run:a,obs});
  }
 }
}
assert(rows.length,'no full-size campaigns');
const ids=rows.map(x=>[x.profile,x.rate,x.arm,x.seed].join('/'));
assert.equal(new Set(ids).size,rows.length,'same campaign provided twice');
const sel=(pred,rs=rows)=>rs.filter(pred);
const starNumbers=[1,2,3,4,5,6,7];
const baseComparisons=[], cohort=[], byStar=[], candidate=[];
const roleRows=[], arenaRows=[];
for(const profile of ['beginner','standard','expert']) for(const rate of [.65,.8,.95]){
 const baseline=sel(r=>r.profile===profile&&r.rate===rate&&r.arm==='current');
 const old=sel(r=>r.profile===profile&&r.rate===rate&&r.arm==='pre-concepts');
 const getPair=(left,right)=>left.flatMap(row=>right.filter(b=>b.seed===row.seed).map(b=>[row,b]));
 const paired=getPair(baseline,old);
 const isFinal=a=>a.run.naturalAcceptance.fights.some(f=>f.finalBoss&&f.result==='win');
 if(paired.length)baseComparisons.push({profile,rate,pairs:paired.length,
  oldFinalWins:paired.filter(([,p])=>isFinal(p)).length,
  currentFinalWins:paired.filter(([a])=>isFinal(a)).length,
  finalsLost:paired.filter(([a,p])=>!isFinal(a)&&isFinal(p)).length,
  finalsGained:paired.filter(([a,p])=>isFinal(a)&&!isFinal(p)).length,
  questionDelta:summary(paired.map(([a,p])=>a.run.asked-p.run.asked)),
  wipeDelta:summary(paired.map(([a,p])=>a.run.wipes-p.run.wipes)),
  maxStarDelta:summary(paired.map(([a,p])=>Math.max(...Object.keys(a.obs.arrival).map(Number))-Math.max(...Object.keys(p.obs.arrival).map(Number))))});
 for(const arm of ['current','pre-concepts','hp','mp','mnd','combo','equipment','enhance','affix','alchemy','gear-drop','materials']){
  const a=sel(r=>r.profile===profile&&r.rate===rate&&r.arm===arm);
  if(!a.length)continue;
  const arenas=a.flatMap(x=>x.obs.arena);
  cohort.push({profile,rate,arm,n:a.length,finalWins:a.filter(isFinal).length,censors:count(a,x=>x.run.censor),
   questions:summary(a.map(x=>x.run.asked)),battles:summary(a.map(x=>x.run.battles)),
   wipes:summary(a.map(x=>x.run.wipes)),expeditions:summary(a.map(x=>x.run.trips)),
   gold:summary(a.map(x=>x.obs.final.gold)),ap:summary(a.map(x=>sum(x.obs.final.ap)/6)),
   learned:summary(a.map(x=>sum(x.obs.final.learned)/6)),unlocked:summary(a.map(x=>x.obs.final.unlocked)),
   equipmentUpdates:summary(a.map(x=>x.run.naturalAcceptance.gearUpdates.filter(y=>y.type==='equip').length)),
   gearRaises:summary(a.map(x=>x.run.naturalAcceptance.gearUpdates.filter(y=>y.type==='enhance').length)),
   affordableAlchemy:summary(a.map(x=>x.run.naturalAcceptance.supplies.filter(y=>y.alchemyIds.length>0).length)),
   equippedEnhanced:summary(a.map(x=>x.obs.final.enhancedGear??0)),equippedStatusAffixRows:summary(a.map(x=>x.obs.final.statusAffixRows??0)),
   equippedStatusAffixRaw:summary(a.map(x=>x.obs.final.statusAffixRaw??0))});
  for(const tier of [1,2,3,4,5]){
   const rr=arenas.filter(r=>r.tier===tier);const won=rr.filter(r=>r.outcome==='win');
   arenaRows.push({profile,rate,arm,tier,attempts:rr.length,wins:won.length,newJobs:sum(won.map(r=>r.newJobs)),outcomes:count(rr,r=>r.outcome),
    attemptedAtLv:summary(rr.map(r=>r.lv)),questions:summary(rr.map(r=>r.questions)),hpSpent:summary(rr.map(r=>r.hpSpent)),mpSpent:summary(rr.map(r=>r.mpSpent))});
  }
  for(const star of starNumbers){
   const arrivals=a.flatMap(x=>{
    const first=x.run.naturalAcceptance.arrival[star];
    return first?[{...first,native:x.obs.arrival[star]}]:[];
   });
   const fights=a.flatMap(x=>x.run.naturalAcceptance.fights.filter(f=>f.star===star));
   const gear=a.flatMap(x=>x.run.naturalAcceptance.gearUpdates.filter(y=>y.visitedMaxStar===star));
   const events=a.flatMap(x=>x.run.economyStep4.events.filter(y=>y.star===star));
   const loot=events.filter(e=>e.kind==='battleRewards').map(e=>e.loot);
   const town=events.filter(e=>e.kind==='return'||e.kind==='feather'||e.kind==='wipe');
   const shortages=a.flatMap(x=>x.run.step8.misses.filter(y=>y.star===star));
   const audit=a.flatMap(x=>Object.values(x.run.step12.byStar??{})).length;
   byStar.push({profile,rate,arm,star,arrivals:arrivals.length,total:a.length,
     level:summary(arrivals.map(x=>avg(x.levels))),arrivalBattle:summary(arrivals.map(x=>x.battle)),
     arrivalTrip:summary(arrivals.map(x=>x.trip)),arrivalQuestions:summary(arrivals.map(x=>x.cumulativeQuestions)),
     gearStar:summary(arrivals.map(x=>avg(x.gear.map(y=>y.star))).filter(x=>x!==null)),
     plus:summary(arrivals.map(x=>avg(x.gear.map(y=>y.enh))).filter(x=>x!==null)),
     apAtEntry:summary(arrivals.map(x=>sum(x.native.ap)/6)),
     goldAtEntry:summary(arrivals.map(x=>x.native.gold)),
     wipes:fights.filter(x=>x.result==='lose').length,
     fights:fights.length,fightQuestions:summary(fights.map(x=>x.questions)),
     gearEquip:gear.filter(x=>x.type==='equip').length,gearEnhance:gear.filter(x=>x.type==='enhance').length,
     goldEarned:sum(loot.map(x=>x.battleGold+x.bountyGold)),goldActuallyLost:sum(town.map(x=>x.loot?.lostGold??0)),
     lootGear:sum(loot.map(x=>x.gear)),lootGearLost:sum(town.map(x=>x.loot?.lostGear??0)),
     apReceived:sum(events.filter(x=>x.kind==='battleRewards').map(x=>sum(x.ap))),
     limitedShopPurchase:shortages.length,loggedEnhancementAuditRows:audit});
   for(const role of [...new Set(fights.map(x=>x.role))]){
    const ff=fights.filter(y=>y.role===role);
    roleRows.push({profile,rate,arm,star,role,attempts:ff.length,wins:ff.filter(x=>x.result==='win').length,
      rounds:summary(ff.map(x=>x.rounds)),questions:summary(ff.map(x=>x.questions)),
      startingHpPct:summary(ff.map(x=>pct(sum(x.before.map(y=>y[0])),sum(x.before.map(y=>y[2]))))),
      startingMpPct:summary(ff.map(x=>pct(sum(x.before.map(y=>y[1])),sum(x.before.map(y=>y[3]))))),
      endedDown:summary(ff.map(x=>x.after.filter(y=>y[0]<=0).length))});
   }
  }
  if(['hp','mp','mnd','combo','equipment','enhance','affix','alchemy','gear-drop','materials'].includes(arm)){
   const p=getPair(a,baseline);
   candidate.push({profile,rate,arm,pairs:p.length,baseWins:p.filter(([,b])=>isFinal(b)).length,trialWins:p.filter(([r])=>isFinal(r)).length,
     negative:p.filter(([r,b])=>!isFinal(r)&&isFinal(b)).length,positive:p.filter(([r,b])=>isFinal(r)&&!isFinal(b)).length,
     questionDelta:summary(p.map(([r,b])=>r.run.asked-b.run.asked)),wipeDelta:summary(p.map(([r,b])=>r.run.wipes-b.run.wipes)),
     gearUpdatesDelta:summary(p.map(([r,b])=>r.run.naturalAcceptance.gearUpdates.length-b.run.naturalAcceptance.gearUpdates.length))});
  }
 }
}
console.log(JSON.stringify({validCampaigns:rows.length,commits:[...new Set(rows.map(x=>x.commit))],
 baseComparisons,cohort,byStar,roleRows,arenaRows,candidate},null,2));
