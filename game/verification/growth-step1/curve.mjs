// Analysis-only: no write into data/, nor replacement of encounter rewards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { levelCap, xpToNext } from '../../js/character.js';

export const requested = [
  [1,10,30,40],[10,20,35,45],[20,30,40,50],[30,40,45,55],
  [40,50,50,60],[50,60,55,65],[60,70,60,70],
];
export function buildCurve(cap, next) {
  const result = [0,0];
  for (let level=1; level<cap; level++) {
    const cost=next(level);
    assert.ok(Number.isFinite(cost)&&cost>=1);
    result.push(result[level]+cost);
  }
  return result; // result[L] = cumulative EXP from Lv1 to reach Lv L
}
export function xpLevel(total, curve) {
  assert.ok(Number.isFinite(total)&&total>=0);
  let lo=1,hi=curve.length-1;
  while(lo<hi){
    const mid=Math.ceil((lo+hi)/2);
    if(curve[mid]<=total) lo=mid; else hi=mid-1;
  }
  return lo;
}
export function summarize(xs) {
  if(!xs.length)return null;
  const values=[...xs].sort((a,b)=>a-b);
  const at=p=>{const i=(values.length-1)*p;return values[Math.floor(i)]+(values[Math.ceil(i)]-values[Math.floor(i)])*(i%1);};
  return {n:values.length,p10:at(.1),median:at(.5),p90:at(.9)};
}
function gearMetrics(party, star) {
  const gear=party.flatMap(m=>Object.values(m.equipment??{}).filter(Boolean));
  return {equipped:gear.length,localTier:gear.filter(x=>x.star>=star).length,
    weaponLocalTier:party.filter(m=>(m.equipment?.weapon?.star??0)>=star).length,
    enhancement:summarize(gear.map(x=>x.enh??0))?.median??null};
}
function capture(shot,star,curves) {
  if(!shot) return null;
  const levels=shot.party.map(x=>x.lv);
  const total=shot.party.map(x=>curves.current[x.lv]+(x.xp??0));
  return {star,site:shot.site,battle:shot.battle,questions:shot.questions,lv:summarize(levels).median,
    xp:summarize(total).median,unspentAp:summarize(shot.party.map(m=>m.ap)).median,
    ...gearMetrics(shot.party,star),projection:Object.fromEntries(Object.entries(curves).map(([k,c])=>
      [k,summarize(total.map(x=>xpLevel(x,c))).median]))};
}
export function evaluateCampaign(input,curves) {
  return Object.entries(input.results).map(([policy,group])=>{
    const rows=group.runs;
    return {policy,seedStart:input.seedStart,trialCount:rows.length, stars:requested.map(([start,end,min,max],i)=>{
      const star=i+1;
      const arrivals=rows.map((x,k)=>({seed:input.seedStart+k, ...capture(x.firstByStar?.[star],star,curves)})).filter(x=>x.star);
      const needed=curves.current[start];
      const credited=summarize(arrivals.map(x=>x.xp));
      return {star,start,end,battlesBudget:[min,max],priorStarCandidateCount:arrivals.length,
        targetStartXp:needed,targetEndXp:curves.current[end],
        targetMeanXpPerBattle:[Math.ceil((curves.current[end]-needed)/max),Math.ceil((curves.current[end]-needed)/min)],
        targetToObservedRate:needed&&credited?.median?+(needed/credited.median).toFixed(2):null,
        arrivals, battle:summarize(arrivals.map(x=>x.battle)), lv:summarize(arrivals.map(x=>x.lv)),
        questions:summarize(arrivals.map(x=>x.questions)),credited};
    })};
  });
}
const entry=process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href;
if(entry){
  const data=await loadLiveData(), cap=levelCap(data);
  const next=l=>xpToNext(data,l);
  const curves={
    current:buildCurve(cap,next),
    // Sensitivity only. No new design is selected on this deterministic relabelling.
    globalDouble:buildCurve(cap,l=>Math.max(1,Math.round(next(l)/2))),
    // Keep the first ten levels unchanged; reduce later marginal costs, not total EXP.
    post10Half:buildCurve(cap,l=>l<10?next(l):Math.max(1,Math.round(next(l)/2))),
    post10Quarter:buildCurve(cap,l=>l<10?next(l):Math.max(1,Math.round(next(l)/4))),
  };
  console.log(JSON.stringify({model:'fixed credited EXP; not a fight rerun, gear/AP/enemy and overlevel feedback not recomputed',
    curves, inputs:process.argv.slice(2).map(path=>evaluateCampaign(JSON.parse(readFileSync(path,'utf8')),curves))},null,2));
}
