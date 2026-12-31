// Summarize native expedition JSONL records without pooling different engine
// commits, policies, or fixture conditions.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';

const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const quantile=(values,p)=>{
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b);
  const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
  return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);
};
export function wilson95(success,total){
  if(!total)return null;
  const z=1.959963984540054,x=success/total,d=1+z*z/total;
  const center=(x+z*z/2/total)/d,radius=z*Math.sqrt((x*(1-x)+z*z/4/total)/total)/d;
  return [Math.max(0,center-radius),Math.min(1,center+radius)];
}
function tally(rows,field){
  const result={};
  for(const r of rows)result[r[field]]=(result[r[field]]??0)+1;
  return result;
}
function distribution(rows,field){
  const a=rows.map(x=>x[field]).filter(Number.isFinite);
  return {n:a.length,mean:mean(a),median:quantile(a,.5),p90:quantile(a,.9)};
}
function itemTotals(rows,...fields){
  const total={};
  for(const row of rows)for(const field of fields)
    for(const [id,n] of Object.entries(row[field]??{}))total[id]=(total[id]??0)+n;
  return total;
}
function metric(rows){
  const counts=tally(rows,'outcome'),clear=counts.clear??0;
  return {n:rows.length,sites:new Set(rows.map(r=>r.site)).size,outcomes:counts,clearRate:clear/rows.length,
    clearWilson95:wilson95(clear,rows.length),actualCorrectRate:rows.reduce((n,x)=>n+x.correct,0)/Math.max(1,rows.reduce((n,x)=>n+x.questions,0)),
    battleCount:rows.reduce((n,x)=>n+x.battles.length,0),
    routeQuestions:distribution(rows,'questions'),routeRounds:distribution(rows,'rounds'),
    battleOnlyHpSpent:distribution(rows,'hpSpent'),battleOnlyMpSpent:distribution(rows,'mpSpent'),
    knockouts:distribution(rows,'boardKnockouts'),settledGearReturned:distribution(rows,'gearReturned'),
    settledGoldDelta:distribution(rows,'goldDelta'),
    fieldItems:itemTotals(rows,'fieldUse'),battleItems:itemTotals(rows,'battleUse'),
    fieldSkillUses:itemTotals(rows,'fieldSkills')};
}
function diagnostics(rows){
  return {
    blockedActions: rows.flatMap(r=>r.battles).reduce((n,b)=>n+(b.blocked??0),0),
    watchdogInterruptions:rows.filter(r=>['timeout','unresolved'].includes(r.outcome)).length,
    negativeArrivalVitals:rows.filter(r=>r.arrival&&(r.arrival.hp<0||r.arrival.mp<0)).length,
    lossesWithReturnedGear:rows.filter(r=>r.outcome==='loss'&&r.gearReturned>0).length,
    // New future mechanics could legitimately add supplies during a route;
    // report as an investigation lead, not automatically a bug.
    routesWithItemUseBeyondInitialStock:rows.filter(r=>{
      const used=itemTotals([r],'fieldUse','battleUse');
      return r.supplies&&Object.entries(used).some(([id,n])=>n>(r.supplies.items[id]??0));
    }).length,
    // These figures help distinguish isolated difficulty from accumulated
    // consumption, but do not control for tactics/encounter or gear choice.
    failuresByLastBattleRole:tally(rows.filter(r=>r.outcome==='loss'&&r.battles.length).map(r=>r.battles.at(-1)),'role'),
    nearFullHpAtLoss:rows.filter(r=>r.outcome==='loss'&&r.battles.at(-1)?.hpBefore>=.85*r.battles.at(-1)?.hpMax).length,
    halfMpAtLoss:rows.filter(r=>r.outcome==='loss'&&r.battles.at(-1)?.mpBefore>=.5*r.battles.at(-1)?.mpMax).length,
  };
}
function battleMetric(rows){
  const byRole={};
  for(const role of ['normal','strong','midboss','boss','bounty']){
    const b=rows.flatMap(r=>r.battles).filter(x=>x.role===role);
    const n=b.length,win=b.filter(x=>x.outcome==='win').length;
    byRole[role]={n,outcomes:tally(b,'outcome'),winRate:n?win/n:null,winWilson95:wilson95(win,n),
      questions:distribution(b,'questions'),rounds:distribution(b,'rounds'),
      hpSpent:distribution(b,'hpSpent'),mpSpent:distribution(b,'mpSpent')};
  }
  return byRole;
}
export function summarize(rows){
  const groups=new Map();
  for(const r of rows){
    assert.equal(r.kind,'expedition');assert(r.provenance?.baselineSHA&&r.provenance?.runnerHash&&r.provenance?.config);
    const k=JSON.stringify(r.provenance);
    if(!groups.has(k))groups.set(k,{rows:[],seen:new Set()});
    const g=groups.get(k),observation=r.site+'/'+r.trial;
    assert(!g.seen.has(observation),'Duplicate within condition: '+observation);
    g.seen.add(observation);g.rows.push(r);
  }
  return [...groups.values()].map(({rows:r})=>({
    provenance:r[0].provenance,total:metric(r),diagnostics:diagnostics(r),
    byStar:Object.fromEntries([...new Set(r.map(x=>x.star))].sort((a,b)=>a-b).map(star=>{
      const s=r.filter(x=>x.star===star);
      return [star,{...metric(s),battlesByRole:battleMetric(s)}];
    })),
    bySite:Object.fromEntries([...new Set(r.map(x=>x.site))].sort().map(site=>{
      const s=r.filter(x=>x.site===site);
      return [site,{star:s[0].star,...metric(s),battlesByRole:battleMetric(s)}];
    })),
    battlesByRole:battleMetric(r),
    // Battle results are conditional on reaching them in an expedition; not
    // independent boss-at-full-health experiments. Wilson only illustrates
    // sampling uncertainty; within-route battle observations are correlated.
    caveat:'Exploratory fixed-kit expedition data; reached-battle metrics are conditional and correlated. Do not infer target success or natural availability.'
  }));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  assert(process.argv.length>2,'Pass JSONL or JSONL.GZ file(s)');
  const rows=process.argv.slice(2).flatMap(file=>(file.endsWith('.gz')?gunzipSync(readFileSync(file)):readFileSync(file))
    .toString('utf8').split('\n').filter(Boolean).map(JSON.parse));
  console.log(JSON.stringify(summarize(rows),null,2));
}
