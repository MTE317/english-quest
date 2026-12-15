// Spoiler-free summaries. Raw route IDs are deliberately not emitted.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const rows=process.argv.slice(2).flatMap(p=>readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)));
assert(rows.length,'No replay pairs');
const ids=new Set();
for(const r of rows){
  const key=[r.mode,r.star,r.stage,r.profile,r.composition,r.partySeed,r.accuracy,r.seed,r.site??r.tier].join(':');
  assert(!ids.has(key),'duplicate replay pair');ids.add(key);
}
const q=(x,percent)=>{
  if(!x.length)return null;
  const a=x.slice().sort((a,b)=>a-b),i=(a.length-1)*percent,j=Math.floor(i);
  return Math.round((a[j]+(a[Math.ceil(i)]-a[j])*(i-j))*100)/100;
};
const rate=(x,n)=>{
  if(!n)return {count:x,n};
  const p=x/n,z=1.959963984540054,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return {count:x,n,pct:Math.round(1000*p)/10,wilson95:[Math.max(0,c-h),Math.min(1,c+h)].map(v=>Math.round(v*1000)/10)};
};
function summarize(population){
  const included=population.filter(r=>!r.baseline.unobserved&&!r.candidate.unobserved);
  const win=(x,mode)=>mode==='route'?Boolean(x.traversed):x.outcome==='win';
  return {
    n:included.length,unobserved:population.length-included.length,exposed:included.filter(r=>r.observedExposure).length,
    winToLoss:included.filter(r=>win(r.baseline,r.mode)&&!win(r.candidate,r.mode)).length,
    lossToWin:included.filter(r=>!win(r.baseline,r.mode)&&win(r.candidate,r.mode)).length,
    ...Object.fromEntries(['baseline','candidate'].map(arm=>{
      const data=included.map(r=>r[arm]),n=data.length;
      return [arm,{
        wins:rate(included.filter(r=>win(r[arm],r.mode)).length,n),
        wipes:rate(included.filter(r=>r.mode==='route'?r[arm].wiped:r[arm].outcome==='loss').length,n),
        timeouts:data.filter(r=>r.outcome==='timeout').length,
        bossReached:data.filter(r=>r.bossReached).length,bossWon:data.filter(r=>r.bossWon).length,
        midbossReached:data.filter(r=>r.midbossReached).length,midbossWon:data.filter(r=>r.midbossWon).length,
        rewardClaims:data.filter(r=>r.unlocked>0).length,unlocked:data.reduce((n,r)=>n+(r.unlocked??0),0),
        ...Object.fromEntries(['questions','rounds','bossEntryHp','bossEntryMp','hpSpent','mpSpent','itemsUsed','alchemyUsed','endingKnockouts'].map(metric=>{
          const xs=data.map(r=>r[metric]).filter(Number.isFinite);
          return [metric,{median:q(xs,0.5),p90:q(xs,0.9)}];
        })),
      }];
    })),
  };
}
const groups=new Map();
for(const r of rows)for(const key of [r.mode,[r.mode,r.accuracy].join(':'),[r.mode,r.star,r.stage,r.accuracy].join(':')]){
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
}
console.log(JSON.stringify(Object.fromEntries([...groups].map(([k,x])=>[k,summarize(x)])),null,2));
