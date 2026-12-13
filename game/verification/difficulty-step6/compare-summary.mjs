import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const quantile=(v,p)=>{
 const xs=v.filter(Number.isFinite).sort((a,b)=>a-b);
 if(!xs.length)return null;
 const i=(xs.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
 return xs[lo]+(xs[hi]-xs[lo])*(i-lo);
};
const stats=v=>({median:quantile(v,.5),p90:quantile(v,.9)});
const won=r=>r.outcome==='win'||r.outcome==='clear';
const valid=r=>['win','loss','wipe','clear','return','fled'].includes(r.outcome);
// Supplemental states can share a campaign seed, stage, and source label.
export function snapshotPairKey(site,snapshot,ordinal,role,seed){
 assert(Number.isSafeInteger(ordinal)&&ordinal>=0,'Missing stable source ordinal');
 return JSON.stringify([site,snapshot.partySeed,snapshot.stage,ordinal,role,seed]);
}
export function summarize(rows){
 const groups=new Map(),pairs=new Map();
 for(const r of rows){
  assert(r.pair&&r.arm);
  const pair=pairs.get(r.pair)??new Map();
  assert(!pair.has(r.arm),`Duplicate ${r.pair}/${r.arm}`);
  pair.set(r.arm,r);pairs.set(r.pair,pair);
  const dims=[r.star,r.siteId,r.stage,r.mode,r.enemyClass,r.accuracy,r.profile,r.composition,r.diary,r.arm];
  const k=JSON.stringify(dims);
  const g=groups.get(k)??{dims,rows:[]};g.rows.push(r);groups.set(k,g);
 }
 for(const [k,p] of pairs)assert(p.has('baseline'),`Missing baseline ${k}`);
 return Array.from(groups.values(),({dims,rows:all})=>{
  const [star,site,stage,mode,role,accuracy,profile,composition,diary,arm]=dims;
  const n=all.filter(valid), wins=n.filter(won);
  const paired=n.flatMap(r=>{const old=pairs.get(r.pair).get('baseline');return valid(old)?[[old,r]]:[];});
  const diff=(key)=>stats(paired.map(([a,b])=>Number.isFinite(a[key])&&Number.isFinite(b[key])?b[key]-a[key]:null));
  const observations={};
  for(const k of ['rounds','questions','initialDamagePct','hpSpent','mpSpent','hpRemainingPct','mpRemainingPct','itemsUsed','alchemyUsed','endingKnockouts'])
   observations[k]={...stats(n.map(r=>r[k])),pairedDifference:diff(k)};
  const sum=k=>n.reduce((s,r)=>s+(r[k]??0),0);
  return {star,site,stage,mode,role,accuracy,profile,composition,diary,arm,n:n.length,wins:wins.length,
   timeouts:all.length-n.length,partySources:new Set(n.map(r=>r.partySeed)).size,paired:paired.length,
   flipsToWin:paired.filter(([a,b])=>!won(a)&&won(b)).length,flipsToLoss:paired.filter(([a,b])=>won(a)&&!won(b)).length,
   wipes:n.filter(r=>r.wiped).length,
   bossReached:n.filter(r=>r.bossReached).length,bossWins:n.filter(r=>r.bossWon).length,
   midbossReached:n.filter(r=>r.midbossReached).length,midbossWins:n.filter(r=>r.midbossWon).length,
   bountyOffers:sum('bountyOffers'),bountyAttempts:sum('bountyAttempts'),bountyWins:sum('bountyWins'),observations};
 });
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const all=process.argv.slice(2).flatMap(p=>readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)));
 assert(all.length);
 console.log(JSON.stringify(summarize(all),null,2));
}
