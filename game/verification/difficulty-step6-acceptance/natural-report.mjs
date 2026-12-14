import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function percentile(samples,q){
 const xs=samples.filter(Number.isFinite).sort((a,b)=>a-b);
 if(!xs.length)return null;
 const at=(xs.length-1)*q, lo=Math.floor(at), hi=Math.ceil(at);
 return xs[lo]+(xs[hi]-xs[lo])*(at-lo);
}
const median=xs=>percentile(xs,0.5);
const p90=xs=>percentile(xs,0.9);
const pct=([r,d])=>d>0?r/d:null;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const ratio=(vitals,k)=>pct([sum(vitals.map(x=>x[k])),sum(vitals.map(x=>x[k+2]))]);
const countItems=rows=>sum(rows.map(r=>sum(Object.values(r.items))));
const countAlchemy=rows=>sum(rows.map(r=>sum(r.alchemyIds.map(id=>r.items[id]))));
const win=f=>f.result==='win';
const roleNames=['normal','elite','midboss','boss','bounty'];
const verifiedRef='a1b8e28c6a222470b67cd7bdc37784a0ae168417';
export function parseFile(file, raw, expected) {
 // The workflow gives each shard its scenario label; verify that the native
 // options and completed seed indices match rather than trusting file names.
 const m=/^(before|after)-(beginner|standard|expert)-(60|80|100)-(0|1)-(balanced|physical|magic|defense|control)-(\d+)\.json$/.exec(basename(file));
 assert(m,'unrecognized raw shard: '+file);
 const [,arm,profile,rate,diary,composition,start]=m;
 assert.equal(raw.commit,expected[arm],file+': wrong native SHA');
 const result=raw.results?.[profile];
 assert.equal(result?.profile,profile,file+': wrong profile');
 assert.equal(result.rate,Number(rate)/100,file+': wrong answer policy');
 assert.equal(raw.economyStep4?.policy,diary==='1'?'diary':'main',file+': wrong diary policy');
 assert.equal(raw.seedStart,Number(start),file+': wrong first seed');
 assert.equal(raw.perCase,result.runs.length,file+': missing case');
 return result.runs.map((r,i)=>{
  assert.equal(r.seedIndex,Number(start)+i,file+': unexpected seed');
  assert.equal(r.campaignSeed,Math.imul(r.seedIndex,0x9e3779b1)>>>0,file+': unchecked seed');
  assert.equal(r.naturalAcceptance?.composition,composition,file+': wrong composition');
  assert.equal(r.naturalAcceptance?.fights?.length,r.battles,file+': missing battles');
  assert.equal(sum(r.naturalAcceptance.fights.map(f=>f.questions)),r.asked,file+': questions mismatch');
  const gotFinal=r.naturalAcceptance.fights.some(f=>f.finalBoss&&win(f));
  const reached=r.naturalAcceptance.fights.some(f=>f.finalBoss);
  assert(r.censor,file+': missing reason the run ended');
  const compact=Object.fromEntries(['naturalAcceptance','battles','asked','wipes','trips','route','censor'].map(k=>[k,r[k]]));
  return {arm,profile,rate:+rate,diary:+diary,composition,limit:raw.limit,seed:r.seedIndex,r:compact,reached,gotFinal};
 });
}
const tag=x=>[x.profile,x.rate,x.diary,x.composition,x.limit].join('/');
export function compare(rows) {
 const groups=new Map();
 for(const x of rows){
  const key=tag(x), g=groups.get(key)??{before:new Map(),after:new Map()};groups.set(key,g);
  assert(!g[x.arm].has(x.seed),'duplicate paired seed: '+key+'/'+x.seed);
  g[x.arm].set(x.seed,x);
 }
 assert(groups.size,'no acceptance cases');
 const cohorts=[],stars=[],classes=[],seeds=[];
 for(const [key,g] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
  assert.deepEqual([...g.before.keys()].sort((a,b)=>a-b),[...g.after.keys()].sort((a,b)=>a-b),'unpaired seeds: '+key);
  const before=[...g.before.values()],after=before.map(x=>g.after.get(x.seed)),meta={cohort:key,profile:before[0].profile,
    accuracy:before[0].rate,diary:before[0].diary,composition:before[0].composition,limit:before[0].limit,n:before.length};
  const delta=fn=>median(after.map((a,i)=>fn(a)-fn(before[i])));
  const wins=xs=>xs.filter(x=>x.gotFinal).length;
  const reaches=xs=>xs.filter(x=>x.reached).length;
  cohorts.push({...meta,finalBossReachedBefore:reaches(before),finalBossReachedAfter:reaches(after),finalKillsBefore:wins(before),
   finalKillsAfter:wins(after),gainedFinalKills:after.filter((a,i)=>a.gotFinal&&!before[i].gotFinal).length,
   lostFinalKills:after.filter((a,i)=>!a.gotFinal&&before[i].gotFinal).length,
   questionsBeforeP90:p90(before.map(x=>x.r.asked)),questionsAfterP90:p90(after.map(x=>x.r.asked)),
   qaDeltaP50:delta(x=>x.r.asked),qaDeltaP90:p90(after.map((x,i)=>x.r.asked-before[i].r.asked)),fightsDeltaP50:delta(x=>x.r.battles),wipesDeltaP50:delta(x=>x.r.wipes),tripsDeltaP50:delta(x=>x.r.trips),
   revisitDeltaP50:delta(x=>x.r.naturalAcceptance.fights.filter(f=>f.lowerStarRevisit).length)});
  for(const arm of ['before','after']){
   const xs=arm==='before'?before:after;
   for(const x of xs){
    const n=x.r.naturalAcceptance;
    seeds.push({...meta,arm,seed:x.seed,finalReached:+x.reached,finalWon:+x.gotFinal,ended:x.r.censor,
     fights:x.r.battles,questions:x.r.asked,wipes:x.r.wipes,trips:x.r.trips,lowerStarRevisits:n.fights.filter(f=>f.lowerStarRevisit).length,
     itemsUsed:countItems(n.consumption),alchemyUsed:countAlchemy(n.consumption),itemsSupplied:countItems(n.supplies),alchemySupplied:countAlchemy(n.supplies)});
   }
   for(let star=1;star<=7;star++){
    const entered=xs.flatMap(x=>x.r.naturalAcceptance.arrival[star]?[x.r.naturalAcceptance.arrival[star]]:[]);
    const allFights=xs.flatMap(x=>x.r.naturalAcceptance.fights.filter(f=>f.star===star));
    const uidGear=xs.map(x=>x.r.naturalAcceptance.gearUpdates.find(e=>e.star===star&&e.type==='equip'&&!e.starter));
    const tripRows=xs.flatMap(x=>{
     const perTrip=new Map(), n=x.r.naturalAcceptance;
     for(const f of n.fights.filter(f=>f.star===star)){const rr=perTrip.get(f.trip)??[];rr.push(f);perTrip.set(f.trip,rr);}
     return [...perTrip].map(([trip,fights])=>{
      const row=x.r.route.find(r=>r.trip===trip);
      const last=n.fights.findLast(r=>r.trip===trip);
      return {trip,cleared:n.clears.some(r=>r.star===star&&r.trip===trip),terminal:last?.star===star?(row?.result??'censored'):'continued-at-other-star',
        fights,after:fights.at(-1).after,before:fights[0].before,
        consumption:n.consumption.filter(r=>r.star===star&&r.trip===trip)};
     });
    });
    stars.push({...meta,arm,star,reached:entered.length,unobserved:xs.length-entered.length,
     arrivalBattleP50:median(entered.map(r=>r.battle)),arrivalLevelP50:median(entered.map(r=>median(r.levels))),
     arrivalQuestionsP50:median(entered.map(r=>r.cumulativeQuestions)),equipmentUpdateSeries:uidGear.filter(Boolean).length,
     firstAtStarEquipBattleP50:median(uidGear.filter(Boolean).map(r=>r.battle)),
     fights:allFights.length,questions:sum(allFights.map(f=>f.questions)),rounds:sum(allFights.map(f=>f.rounds)),
     lowerStarRevisits:allFights.filter(f=>f.lowerStarRevisit).length,
     participatingExpeditions:tripRows.length,expeditionsWithClear:tripRows.filter(r=>r.cleared).length,
     expeditionsWithBoss:tripRows.filter(r=>r.fights.some(f=>f.role==='boss')).length,
     expeditionsWithBossWin:tripRows.filter(r=>r.fights.some(f=>f.role==='boss'&&win(f))).length,
     terminalWipes:tripRows.filter(r=>r.terminal==='wipe').length,
     terminalRetreats:tripRows.filter(r=>['retreat','gear-retreat'].includes(r.terminal)).length,
     terminalsReturned:tripRows.filter(r=>['return','gear-bank'].includes(r.terminal)).length,
     movedOtherStar:tripRows.filter(r=>r.terminal==='continued-at-other-star').length,censoredTrips:tripRows.filter(r=>r.terminal==='censored').length,
     postStarHpP50:median(tripRows.map(r=>ratio(r.after,0))),postStarMpP50:median(tripRows.map(r=>ratio(r.after,1))),
     netHpLossP50:median(tripRows.map(r=>ratio(r.before,0)-ratio(r.after,0))),netMpLossP50:median(tripRows.map(r=>ratio(r.before,1)-ratio(r.after,1))),
     itemsUsed:countItems(tripRows.flatMap(r=>r.consumption)),alchemyUsed:countAlchemy(tripRows.flatMap(r=>r.consumption)),
     endedKO:sum(tripRows.map(r=>r.after.filter(x=>x[0]<=0).length))});
    for(const role of roleNames){
     const fs=allFights.filter(f=>f.role===role);
     classes.push({...meta,arm,star,role,attempts:fs.length,wins:fs.filter(win).length,losses:fs.filter(f=>f.result==='lose').length,
       winRate:pct([fs.filter(win).length,fs.length]),questionsP50:median(fs.map(f=>f.questions)),questionsP90:p90(fs.map(f=>f.questions)),
       roundsP50:median(fs.map(f=>f.rounds)),roundsP90:p90(fs.map(f=>f.rounds)),
       endHpP50:median(fs.map(f=>ratio(f.after,0))),endMpP50:median(fs.map(f=>ratio(f.after,1)))});
    }
   }
  }
 }
 return {cohorts,stars,classes,seeds};
}
const csv=rows=>{
 assert(rows.length);
 const fields=Object.keys(rows[0]);
 const safe=x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"';
 return fields.join(',')+'\n'+rows.map(r=>fields.map(k=>safe(r[k])).join(',')).join('\n')+'\n';
};
export function assertWorkflowPlan(table){
 const got=new Map(table.cohorts.map(c=>[c.cohort,c.n]));
 for(const p of ['beginner','standard','expert'])assert.equal(got.get(p+'/80/0/balanced/300'),12,'missing primary 12 paired seeds: '+p);
 for(const [rate,diary] of [[60,0],[100,0],[80,1]])assert.equal(got.get('standard/'+rate+'/'+diary+'/balanced/300'),6);
 for(const c of ['physical','magic','defense','control'])assert.equal(got.get('standard/80/0/'+c+'/300'),4);
 assert.equal(got.size,10,'unexpected workflow cohorts');
 for(const [key,n] of got)for(const arm of ['before','after']){
  const seeds=table.seeds.filter(s=>s.cohort===key&&s.arm===arm).map(s=>s.seed).sort((a,b)=>a-b);
  assert.deepEqual(seeds,Array.from({length:n},(_,i)=>i+1),'unexpected independent seed set: '+key+'/'+arm);
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [inputs,output,after,mode]=process.argv.slice(2);
 assert(inputs&&output&&after,'usage: natural-report.mjs RAW-DIR OUT-DIR CANDIDATE-SHA [--workflow]');
 assert.match(after,/^[0-9a-f]{40}$/);
 const expected={before:verifiedRef,after};
 const raw=readdirSync(inputs).filter(f=>f.endsWith('.json')).flatMap(f=>parseFile(f,JSON.parse(readFileSync(join(inputs,f))),expected));
 const result=compare(raw);
 if(mode==='--workflow')assertWorkflowPlan(result);
 mkdirSync(output,{recursive:true});
 for(const [key,rs] of Object.entries(result))writeFileSync(join(output,key+'.csv'),csv(rs));
 writeFileSync(join(output,'summary.json'),JSON.stringify({schema:1,refs:expected,cohorts:result.cohorts,
  totalBattles:sum(raw.map(row=>row.r.battles)),pairedSeries:raw.length/2},null,2)+'\n');
}
