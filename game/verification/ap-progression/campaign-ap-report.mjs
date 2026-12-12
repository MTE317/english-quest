// Reproducible Phase B aggregates of existing live-engine campaign traces. Node only.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [input,out,grass]=process.argv.slice(2);
assert(input&&out,'Usage: node campaign-ap-report.mjs campaign.json output-directory [grass.json]');
const raw=JSON.parse(readFileSync(input,'utf8'));
const farms=grass?JSON.parse(readFileSync(grass,'utf8')):null;
const checkpoints=[10,20,30,50,75,100,150,200,250,300,400,500];
const mean=xs=>xs.length?xs.reduce((p,v)=>p+v,0)/xs.length:null;
const q=(xs,p=.5)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]:null;
const fmt=(v)=>typeof v==='number'&&!Number.isInteger(v)?Math.round(100*v)/100:v??'';
const sum=(xs)=>xs.reduce((p,v)=>p+v,0);
const csv=(name,rows)=>writeFileSync(join(out,name),rows.map(r=>r.map(fmt).join(',')).join('\n')+'\n');
mkdirSync(out,{recursive:true});
const groups=[
 ...Object.entries(raw.results).map(([name,g])=>({name,g,sequence:raw})),
 ...(farms?Object.entries(farms.results).map(([name,g])=>({name:'grass_control_'+name,g,sequence:farms})):[]),
];
const traceRows=[], endpointRows=[], checkRows=[], starRows=[], ratesRows=[], incomeRows=[];
for(const {name,g,sequence} of groups){
 const runs=g.runs;
 for(const [j,r] of runs.entries()){
  assert.equal(r.battles,r.apTrace.length);
  const seed=r.seedIndex??sequence.seedStart+j;
  const prior=Array(6).fill(0);
  for(const row of r.apTrace){
   for(const [i,value] of row.awarded.entries()){
    assert(Number.isFinite(value)&&value>=0);
    prior[i]+=value;
    assert.equal(row.earned[i],prior[i]);
    assert.equal(row.available[i]-row.before[i],value);
   }
   const {battle,trip,questions,asked,correctAnswers,star,site,floor,boss,outcome,enemies,awarded,earned,available,before}=row;
   traceRows.push([name,seed,battle,trip,questions,asked,correctAnswers,star,site,floor,+boss,outcome,
    enemies.length,enemies.join('|'),...awarded,...earned,...available,...before]);
  }
  let maxStar=0, affected=0;
  let lowerTierLoss=0,lateTierGain=0;
  for(const row of r.apTrace){
   maxStar=Math.max(maxStar,row.star);
   // Post-hoc only; no purchases, survival or route feedback are modeled.
   const highestCleared=Math.max(0,...Object.entries(r.milestones).filter(([,x])=>x.battle<row.battle).map(([k])=>Number(k)));
   if(highestCleared-row.star>=2){
    affected++;lowerTierLoss+=mean(row.awarded.map(n=>n-Math.ceil(n*.5)));
   }
   if(row.star>=5)lateTierGain+=mean(row.awarded.map(n=>Math.round(n*.15)));
  }
  const earned=mean(r.apTrace.at(-1)?.earned??Array(6).fill(0));
  incomeRows.push([name,seed,maxStar,r.battles,earned,affected,earned-lowerTierLoss,earned+lateTierGain]);
  endpointRows.push([name,seed,g.rate,g.hours,r.battles,r.apTrace.at(-1)?.trip,r.asked,r.wins,r.wipes,
   Math.max(...r.apTrace.map(x=>x.star),0),r.censor,...r.apInitial,...r.apTrace.at(-1).available]);
 }
 for(const n of checkpoints){
  const rows=runs.flatMap(r=>r.apTrace[n-1]?[r.apTrace[n-1]]:[]);
  const parties=rows.map(r=>mean(r.earned));
  checkRows.push([name,g.rate,g.hours,n,rows.length,runs.length,q(parties,.1),q(parties),q(parties,.9),
   q(rows.map(r=>Math.min(...r.earned))),q(rows.map(r=>Math.max(...r.earned))),q(rows.map(r=>r.trip)),q(rows.map(r=>r.questions)),
   q(rows.map(r=>r.star)),q(rows.map(r=>mean(r.available)))]);
 }
 for(const star of [1,2,3,4,5,6,7]){
  const arrivals=runs.flatMap(r=>{
   const j=r.apTrace.findIndex(x=>x.star===star);
   return j===-1?[]:[{x:r.apTrace[j],prior:r.apTrace[j-1]}];
  });
  const arr=(pick)=>arrivals.map(pick);
  const clears=runs.flatMap(r=>r.milestones[star]?[r.milestones[star].battle]:[]);
  starRows.push([name,star,arrivals.length,runs.length,q(arr(({x})=>x.battle)),q(arr(({x})=>x.trip)),
   q(arr(({prior})=>prior?.questions??0)),q(arr(({prior})=>mean(prior?.earned??[0]))),
   q(arr(({x})=>mean(x.before))),clears.length,q(clears)]);
  for(const scope of ['all','other','boss']){
   const rows=runs.flatMap(r=>r.apTrace.filter(x=>x.star===star&&(scope==='all'||x.boss===(scope==='boss'))));
   const win=rows.filter(r=>r.outcome==='win');
   const total=sum(rows.map(x=>mean(x.awarded)));
   const qs=sum(rows.map(x=>x.asked));
   const perStarTrips=sum(runs.map(r=>new Set(r.apTrace.filter(x=>x.star===star&&(scope==='all'||x.boss===(scope==='boss'))).map(x=>x.trip)).size));
   ratesRows.push([name,star,scope,rows.length,win.length,perStarTrips,qs,total,rows.length?total/rows.length:null,
    mean(win.map(x=>mean(x.awarded))),qs?total*100/qs:null,perStarTrips?total/perStarTrips:null,
    mean(win.map(x=>x.enemies.length)),mean(rows.map(x=>x.asked))]);
  }
 }
}
const ix=(n)=>Array.from({length:6},(_,i)=>n+'_'+(i+1));
csv('ap-trace.csv',[['case','seed','battle','trip','questions','asked_this_battle','correct_this_battle','star','site','floor','goal_boss','outcome','enemy_count','enemy_ids',...ix('award'),...ix('earned'),...ix('available'),...ix('before')],...traceRows]);
csv('ap-endpoints.csv',[['case','seed','nominal_accuracy','hours_per_model_day','battles','trip_at_last_battle','questions','wins','wipes','max_star','censor',...ix('initial_ap'),...ix('last_battle_balance')],...endpointRows]);
csv('ap-checkpoints.csv',[['case','nominal_accuracy','hours_per_model_day','battle','observed_seeds','total_seeds','earned_ap_partymean_p10','earned_ap_partymean_p50','earned_ap_partymean_p90','party_min_earned_p50','party_max_earned_p50','trip_p50','questions_p50','current_star_p50','available_ap_partymean_p50'],...checkRows]);
csv('ap-arrivals.csv',[['case','star','observed_seeds','total_seeds','arrival_battle_p50','arrival_trip_p50','questions_before_arrival_p50','earned_ap_before_arrival_partymean_p50','ap_balance_before_arrival_partymean_p50','reference_boss_clear_seeds','reference_boss_clear_battle_p50'],...starRows]);
csv('ap-reward-rates.csv',[['case','star','scope','attempts','wins','trips_touched','questions','total_ap_per_member','ap_per_attempt','ap_per_win','ap_per_100_questions','ap_per_trip_touched','enemies_per_win','questions_per_attempt'],...ratesRows]);

csv('ap-income-options.csv',[['case','seed','max_star','battles','current_earned_per_member','attempts_2plus_stars_below_highest_reference_clear','posthoc_half_ap_2plus_below_highest_reference_clear','posthoc_plus15pct_star5_plus'],...incomeRows]);
