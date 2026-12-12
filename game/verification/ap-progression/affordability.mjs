// Join recorded current-rule AP awards against proposal budgets. This does not
// replay changed purchases or prove that the actual party reaches the checkpoint.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

import {parseCsvRecords} from '../../js/csv.js';
import {gunzipSync} from 'node:zlib';
const dir=new URL('../../../docs/design/ap-progression/',import.meta.url);
const plans=JSON.parse(readFileSync(new URL('portfolio-costs.json',dir),'utf8')).plans;
if(!process.argv[2])throw Error('Supply the natural engine trace CSV/JSON file');
const file=process.argv[2];
const zipped=file.endsWith('.gz');
const source=zipped?gunzipSync(readFileSync(file)).toString('utf8'):readFileSync(file,'utf8');
let byCase;
if(file.replace(/\.gz$/,'').endsWith('.csv')){
  const [head,...values]=parseCsvRecords(source), traces=new Map();
  for(const value of values){
    const x=Object.fromEntries(head.map((k,i)=>[k,value[i]]));
    const key=JSON.stringify([x.case,x.seed]);
    if(!traces.has(key))traces.set(key,{label:x.case,apInitial:[20],apTrace:[]});
    traces.get(key).apTrace.push({battle:+x.battle,trip:+x.trip,questions:+x.questions,star:+x.star,
      goal:!!+x.goal_boss,outcome:x.outcome,awarded:Array.from({length:6},(_,i)=>+x['award_'+(i+1)]),
      earned:Array.from({length:6},(_,i)=>+x['earned_'+(i+1)])});
  }
  byCase={};
  for(const t of traces.values()){
    t.apTrace.sort((a,b)=>a.battle-b.battle);
    assert(t.apTrace.every((x,i)=>x.battle===i+1),'trace missing battle');
    (byCase[t.label]??=[]).push(t);
  }
} else {
  const parsed=JSON.parse(source);
  byCase=parsed.results??parsed.cases;
}
assert(byCase&&typeof byCase==='object');
const targetFights=[10,20,30,50,75,100,150,200,250,300,400,500];
const median=xs=>{
  const x=[...xs].sort((a,b)=>a-b);
  if(!x.length)return null;
  return (x[Math.floor(x.length/2)]+x[Math.floor((x.length-1)/2)])/2;
};
const labels={
  finalAffinityMain65:'65%,日誌なし',finalAffinityMain:'80%,日誌なし',
  finalAffinityMain95:'95%,日誌なし',finalAffinityMainDiary1:'80%,日誌あり',
};
const group=[];const checkpoints=[];
for(const [key,value] of Object.entries(byCase)){
  const series=Array.isArray(value)?value:value.runs;
  if(!Array.isArray(series)||!series.length||!series.every(r=>Array.isArray(r.apTrace??r.trace)))continue;
  const scen=labels[key]??key;
  for(const plan of plans)for(const policy of ['current','late-plus-15','graduated-half']){
    const actual=[];
    for(const run of series){
      const trace=run.apTrace??run.trace;
      const start=run.apInitial?.[0]??20;
      let bonus=0, crossing=null, highestCleared=key.startsWith('grass_control')?3:0;
      if(plan.ap<=start)crossing={battle:0,trip:0,questions:0,star:0};
      for(const t of trace) {
        if(policy==='late-plus-15'&&t.star>=5&&t.awarded?.[0]>0)bonus+=Math.round(.15*t.awarded[0]);
        if(policy==='graduated-half'&&t.star<=highestCleared-2&&t.awarded?.[0]>0)
          bonus-=t.awarded[0]-Math.ceil(t.awarded[0]*.5);
        if((t.goal||t.boss)&&t.outcome==='win')highestCleared=Math.max(t.star,highestCleared);
        const gross=start+t.earned[0]+bonus;
        if(!crossing&&gross>=plan.ap)crossing={battle:t.battle,trip:t.trip,questions:t.questions,star:t.star};
      }
      if(crossing)actual.push(crossing);
    }
    group.push({scenario:scen,plan:plan.id,name:plan.name,band:plan.band,policy,ap:plan.ap,
      jobUnlockGoldQuote:plan.gold,observed:actual.length,seeds:series.length,
      // Conditional median of observed crossers, not proof most starters reached.
      battles:median(actual.map(v=>v.battle)),startedTrips:median(actual.map(v=>v.trip)),
      questions:median(actual.map(v=>v.questions)),starMedian:median(actual.map(v=>v.star)),
      nonCrossers:series.length-actual.length});
  }
  for(const f of targetFights){
    const found=series.flatMap(run=>{
      const t=(run.apTrace??run.trace).find(r=>r.battle===f);
      return t?[t]:[];
    });
    const collective=found.flatMap(t=>t.earned);
    checkpoints.push({scenario:scen,battle:f,observed:found.length,seeds:series.length,
      medianEarnedFirst:median(found.map(t=>t.earned[0])),eachMemberEarnedRange:collective.length?[Math.min(...collective),Math.max(...collective)]:null,
      medianQuestions:median(found.map(t=>t.questions)),medianStartedTrips:median(found.map(t=>t.trip))});
  }
}
assert(group.length>0,'No compatible natural test cases found');
const columns=Object.keys(group[0]);
const q=x=>'"'+String(x??'').replaceAll('"','""')+'"';
writeFileSync(new URL('affordability.csv',dir),[columns.join(','),...group.map(r=>columns.map(k=>q(r[k])).join(','))].join('\n')+'\n');
console.log({cases:new Set(group.map(r=>r.scenario)).size,plans:plans.length,rows:group.length,checkpoints:checkpoints.length});
