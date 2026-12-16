// Deterministic developer-only aggregation; no enemy identity in the aggregate.
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
const group=new Map(), pairs=new Map(), all=new Map();
const inputs=process.argv.slice(2);
const counts={battle:0,coverage:0};
const nfields=['rounds','questions','dealt','taken','healHP','healMP','focusDamage','focusMP','knockouts','ultimates','alchemyUsed','guards','incapacitations','matchingUses','inheritedUses'];
const pack=(xs)=>xs.join('|');
for(const path of inputs)for await(const line of createInterface({input:createReadStream(path),crlfDelay:Infinity})){
 if(!line.trim())continue;
 const r=JSON.parse(line);
 if(r.kind!=='battle'){counts.coverage++;continue;}
 counts.battle++;
 const {scope,key,star,stage,mode,accuracy,enemyRole,agent,seed}=r;
 const stratum=[scope,key,star,stage,mode,accuracy,enemyRole];
 const uid=pack([...stratum,agent]), sid=pack([...stratum,seed]);
 const won=r.outcome==='win'||r.win===true||r.won===true;
 const a=group.get(uid)??{scope,key,star,stage,mode,accuracy,enemyRole,agent,n:0,wins:0,seedSet:new Set(),metrics:{},skillIds:new Set()};
 a.n++;a.wins+=Number(won);a.seedSet.add(seed);
 for(const field of nfields)if(Number.isFinite(r[field]))(a.metrics[field]??=[]).push(r[field]);
 for(const id of Object.keys(r.skillUses??{}))a.skillIds.add(id);
 group.set(uid,a);
 const pp=pairs.get(sid)??{stratum};if(agent in pp)throw new Error('Duplicate paired battle '+sid+'/'+agent);
 pp[agent]=won;pairs.set(sid,pp);
 const whole=all.get(pack([scope,key,mode,agent]))??{scope,key,mode,agent,n:0,wins:0,matchingCasts:0,inheritedCasts:0};
 whole.n++;whole.wins+=Number(won);whole.matchingCasts+=r.matchingUses;whole.inheritedCasts+=r.inheritedUses;
 all.set(pack([scope,key,mode,agent]),whole);
}
function quantile(xs,q){const ys=xs.toSorted((a,b)=>a-b);return ys[Math.max(0,Math.ceil(q*ys.length)-1)]}
function ci(w,n){const z=1.95996398454,q=w/n,d=1+z*z/n,c=(q+z*z/(2*n))/d,h=z*Math.sqrt((q*(1-q)+z*z/(4*n))/n)/d;return [Math.max(0,c-h),Math.min(1,c+h)]}
const paired=new Map();
for(const p of pairs.values()){
 const id=pack(p.stratum),g=paired.get(id)??{stratum:p.stratum,n:0,helped:0,hurt:0,incomplete:0};
 if(!('basic' in p)||!('tactical' in p))g.incomplete++;
 else{g.n++;g.helped+=Number(p.tactical&&!p.basic);g.hurt+=Number(!p.tactical&&p.basic);}
 paired.set(id,g);
}
const cells=[...group.values()].map(a=>{
 const {seedSet,skillIds,metrics,...fields}=a;
 return {...fields,rate:a.wins/a.n,ci95:ci(a.wins,a.n),seeds:seedSet.size,uniqueCastIds:skillIds.size,metric:Object.fromEntries(Object.entries(metrics).map(([k,x])=>[k,{average:x.reduce((a,b)=>a+b,0)/x.length,median:quantile(x,.5),p90:quantile(x,.9)}]))};
});
console.log(JSON.stringify({counts,warning:'Representative formations, late unlocks are conditional; pooled totals are descriptions, not independent causal estimates.',rollup:[...all.values()],paired:[...paired.values()],cells},null,2));
