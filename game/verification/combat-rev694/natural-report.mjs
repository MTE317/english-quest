// Paired natural campaigns at the actual post-683, post-692, post-694 revisions.
// Zero rows in a cohort means not measured, never loss or non-progress.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
const revisions=new Map([
 ['ce83623c714f50b9753e4612d52a9a26f5b64a04','concepts'],
 ['63d2dead7d8f3ef5998a0e58d81cff6d65549598','reactions'],
 ['335c096d2c8042a4ac9e0800690fe3409f5b3bae','support']
]);
const dirs=process.argv.slice(2);
assert(dirs.length,'supply directories containing decompressed Actions artifact folders');
const labels=['concepts','reactions','support','guard-aware'];
const optIn=JSON.parse(fs.readFileSync(new URL('../../../data/basic_job_rules.json',import.meta.url),'utf8').replace(/^\uFEFF/,'')).player_support.skills;
const commandCount=(r,selector)=>sum(Object.values(r.economyStep4.activatedByStar).flatMap(m=>Object.entries(m).filter(([id])=>selector(id)).map(([,n])=>n)));
const qa=(n,v)=>n.length?[...n].sort((a,b)=>a-b)[Math.ceil(n.length*v)-1]:null;
const sum=xs=>xs.reduce((a,b)=>a+b,0), average=xs=>xs.length?Math.round(100*sum(xs)/xs.length)/100:null;
const desc=xs=>({n:xs.length,mean:average(xs),p50:qa(xs,.5),p90:qa(xs,.9)});
const win=(run)=>run.naturalAcceptance.fights.some(f=>f.finalBoss&&f.result==='win');
const reached=(run,star)=>Boolean(run.eq683.arrival[star]);
const deepest=run=>Math.max(0,...Object.keys(run.eq683.arrival).map(Number));
const missing=[];
function* discover(root){
 for(const entry of fs.readdirSync(root,{withFileTypes:true})){
  const name=path.join(root,entry.name);
  if(entry.isDirectory())yield*discover(name);
  else if(entry.name.endsWith('.json.gz'))yield name;
 }
}
const runs=new Map(), smoke=[];
for(const folder of dirs)for(const fn of discover(folder)){
 let d;
 try{d=JSON.parse(gunzipSync(fs.readFileSync(fn)));}catch(e){missing.push({file:path.basename(fn),reason:e.code??e.name});continue;}
 const recorded=revisions.get(d.commit);
 assert(recorded,'artifact revision is not recognized: '+d.commit);
 const revision=d.eq694Policy==='observable-warning'&&recorded==='support'?'guard-aware':recorded;
 for(const [profile,{rate,runs:rr}] of Object.entries(d.results))for(const row of rr){
  assert(row.eq683?.arm==='current'&&row.naturalAcceptance&&row.economyStep4);
  assert([.65,.8,.95].includes(rate));
  assert(Number.isSafeInteger(row.seedIndex));
  if(d.limit<300){
    smoke.push({revision,profile,rate,seed:row.seedIndex,cap:d.limit,battles:row.battles,wins:row.wins,wipes:row.wipes,questions:row.asked,
      maxStar:deepest(row),arena:row.eq683.arena.map(e=>({tier:e.tier,lv:e.lv,outcome:e.outcome}))});
    continue;
  }
  const key=[profile,rate,row.seedIndex].join(':');
  if(!runs.has(key))runs.set(key,{profile,rate,seed:row.seedIndex});
  assert(!runs.get(key)[revision],'duplicate trajectory '+key+'/'+revision);
  runs.get(key)[revision]=row;
 }
}
const records=[...runs.values()], cohort=[], paired=[], byStar=[], arena=[];
const stock=(snapshot,key)=>sum(Object.entries(snapshot?.materials??{}).filter(([id])=>key.test(id)).map(([,n])=>n));
const cut=(rows,get)=>desc(rows.map(get).filter(v=>Number.isFinite(v)));
for(const profile of ['beginner','standard','expert'])for(const rate of [.65,.8,.95]){
 const group=records.filter(r=>r.profile===profile&&r.rate===rate);
 if(!group.length)continue;
 for(const revision of labels){
  const rr=group.map(r=>r[revision]).filter(Boolean);
  if(!rr.length)continue;
  const finals=rr.filter(win).length;
  cohort.push({revision,profile,rate,n:rr.length,finalWins:finals,capNonclear:rr.filter(x=>!win(x)&&x.battles>=300).length,
    terminalProblems:rr.filter(x=>x.halt&&/no legitimate|invalid|blocked|travel/i.test(x.halt)).length,
    battles:cut(rr,x=>x.battles),worldQuestions:cut(rr,x=>x.asked),trips:cut(rr,x=>x.trips),
    arenaQuestions:cut(rr,x=>sum(x.eq683.arena.map(e=>e.questions))),wipes:cut(rr,x=>x.wipes),
    actualGuardCommands:cut(rr,x=>commandCount(x,id=>id==='__guard')),
    selectedGuardCommands:cut(rr,x=>x.policy?.defends??0),observedOptInSkillExecutions:cut(rr,x=>commandCount(x,id=>Object.hasOwn(optIn,id))),questsPaidAlchemy:cut(rr,x=>x.naturalAcceptance.supplies.filter(z=>z.alchemyIds?.length).length)});
  for(let tier=1;tier<=5;tier++){
   const events=rr.flatMap(z=>z.eq683.arena.filter(e=>e.tier===tier));
   arena.push({revision,profile,rate,tier,attempts:events.length,wins:events.filter(e=>e.outcome==='win').length,jobs:sum(events.map(e=>e.newJobs)),
      level:cut(events,e=>e.lv),questions:cut(events,e=>e.questions),hpSpent:cut(events,e=>e.hpSpent),mpSpent:cut(events,e=>e.mpSpent)});
  }
  for(let star=1;star<=7;star++){
   const entries=rr.flatMap(x=>reached(x,star)?[{native:x.eq683.arrival[star],record:x.naturalAcceptance.arrival[star]}]:[]);
   const ff=rr.flatMap(x=>x.naturalAcceptance.fights.filter(z=>z.star===star));
   const allEvents=rr.flatMap(x=>x.economyStep4.events.filter(z=>z.star===star));
   const battleEvents=allEvents.filter(e=>e.kind==='battleRewards');
   const settlements=allEvents.filter(e=>['return','feather','wipe'].includes(e.kind));
   byStar.push({revision,profile,rate,star,campaigns:rr.length,arrivals:entries.length,
     entryLevel:cut(entries,x=>average(x.native.lv)),entryGold:cut(entries,x=>x.native.gold),
     entryUnspentAp:cut(entries,x=>average(x.native.ap)),entryUnlockedJobs:cut(entries,x=>x.native.unlocked),
     entryMagicMaterials:cut(entries,x=>stock(x.native,/^mana_star_/)),
     entryStones:cut(entries,x=>stock(x.native,/^enhancement_stone_(?:star_)?\d+$/)),
     entryEssences:cut(entries,x=>stock(x.native,/^essence_/)),
     entryAvgGearStar:cut(entries,x=>average(x.record.gear.map(y=>y.star))),
     entryAvgEnhance:cut(entries,x=>average(x.record.gear.map(y=>y.enh))),
     reachedAtBattle:cut(entries,x=>x.record.battle),reachedAtTrip:cut(entries,x=>x.record.trip),
     reachedAfterQuestions:cut(entries,x=>x.record.cumulativeQuestions),
     encounters:ff.length,wins:ff.filter(x=>x.result==='win').length,wipes:ff.filter(x=>x.result==='lose').length,
     rounds:cut(ff,x=>x.rounds),questions:cut(ff,x=>x.questions),
     startingHpPct:cut(ff,x=>100*sum(x.before.map(y=>y[0]))/sum(x.before.map(y=>y[2]))),
     startingMpPct:cut(ff,x=>100*sum(x.before.map(y=>y[1]))/sum(x.before.map(y=>y[3]))),
     incapacitatedAtEnd:cut(ff,x=>x.after.filter(y=>y[0]<=0).length),
     goldEarned:sum(battleEvents.map(e=>e.gold)),apEarned:sum(battleEvents.map(e=>sum(e.ap))),
     gearRecovered:sum(settlements.map(e=>e.loot?.keptGear??0)),gearLost:sum(settlements.map(e=>e.loot?.lostGear??0)),
     goldLost:sum(settlements.map(e=>e.loot?.lostGold??0)),enhancements:allEvents.filter(e=>e.kind==='enhance').length,
     affordablePreparation:rr.flatMap(x=>x.naturalAcceptance.supplies.filter(e=>e.star===star&&e.alchemyIds?.length)).length,
     usage:rr.flatMap(x=>x.naturalAcceptance.consumption.filter(e=>e.star===star&&e.alchemyIds?.length)).length});
  }
 }
 for(const [from,to] of [['concepts','reactions'],['reactions','support'],['concepts','support'],['support','guard-aware']]){
  const pairs=group.filter(x=>x[from]&&x[to]);
  if(!pairs.length)continue;
  paired.push({profile,rate,from,to,pairs:pairs.length,
    clearsBefore:pairs.filter(x=>win(x[from])).length,clearsAfter:pairs.filter(x=>win(x[to])).length,
    clearToFail:pairs.filter(x=>win(x[from])&&!win(x[to])).length,failToClear:pairs.filter(x=>!win(x[from])&&win(x[to])).length,
    questionDelta:cut(pairs,x=>x[to].asked-x[from].asked),wipeDelta:cut(pairs,x=>x[to].wipes-x[from].wipes),
    roundsDelta:cut(pairs,x=>sum(x[to].naturalAcceptance.fights.map(y=>y.rounds))-sum(x[from].naturalAcceptance.fights.map(y=>y.rounds))),
    deepestStarDelta:cut(pairs,x=>deepest(x[to])-deepest(x[from])),
    budgetDelta:cut(pairs,x=>x[to].eq683.final.gold-x[from].eq683.final.gold)});
 }
}
console.log(JSON.stringify({revisions:Object.fromEntries(revisions),caseKeys:records.length,missing,smoke,cohort,byStar,arena,paired},null,2));
