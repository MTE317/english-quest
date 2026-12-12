// Summarize completed matched early-campaign trials without treating a
// right-censored boss attempt as a loss or as a clear at the trial limit.
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const avg=xs=>xs.length?sum(xs)/xs.length:null;
const med=xs=>{
  if(!xs.length)return null;
  const a=[...xs].sort((x,y)=>x-y),i=Math.floor(a.length/2);
  return a.length%2?a[i]:(a[i-1]+a[i])/2;
};
const scales=[0,.5,1],rates=[65,80,95],seeds=[1,2,3];

export function harvest(dir){
  const found=new Map();
  for(const f of readdirSync(dir)){
    const match=f.match(/^case-(0|\.5|1)-(65|80|95)-(1|2|3)\.json$/);
    if(!match)continue;
    const [scale,rate,seed]=match.slice(1).map(Number);
    const raw=JSON.parse(readFileSync(join(dir,f),'utf8'));
    assert.equal(raw.limit,60);assert.equal(raw.seedStart,seed);assert.equal(raw.perCase,1);
    const [[profile,result]]=Object.entries(raw.results);
    assert.equal(result.rate,rate/100);assert.equal(result.hours,0);assert.equal(result.runs.length,1);
    const [r]=result.runs;
    assert.equal(r.stage7.mode,'three');
    assert(r.battles<=raw.limit);
    const lead=r.stage7.purchases.filter(e=>e.member===0);
    const earn=(kind)=>lead.filter(x=>kind.includes(x.kind)).reduce((t,x)=>t+x.cost,0);
    const milestones=Object.values(r.milestones);
    const first=node=>milestones.find(m=>m.node===node)?.battle??null;
    const mapU=(kind,items)=>Object.fromEntries(['warrior_U01','knight_U01','white_mage_U01'].map(id=>{
      const match=items.find(x=>x.id===id&&(!kind||x.kind===kind));
      return [id,match?{battle:match.battle,trip:match.trip,questions:match.questions}:null];
    }));
    const key=[scale,rate,seed].join(':');
    assert(!found.has(key),key);
    found.set(key,{profile,scale,rate,seed,limit:raw.limit,
      battles:r.battles,trips:r.trips,questions:r.asked,wins:r.wins,wipes:r.wipes,retreats:r.retreats,halt:r.halt,
      gram:first('map1_well'),grondel:first('map2_stoneguard_pass'),apSpentLead:earn(['learn','upgrade']),
      gSpentLeadVisits:earn(['visit']),apSpentTeam:sum(r.stage7.purchases.filter(e=>['learn','upgrade'].includes(e.kind)).map(e=>e.cost)),
      endApLead:r.final.ap[0],endGold:r.final.gold,firstEquip:mapU('equip',lead),firstAvailable:r.stage7.availability,
      firstCast:mapU(null,r.stage7.casts)});
  }
  const rows=scales.flatMap(s=>rates.flatMap(r=>seeds.map(i=>{
    const k=[s,r,i].join(':');assert(found.has(k),'missing '+k);return found.get(k);
  })));
  const collapse=xs=>({n:xs.length,totalBattles:sum(xs.map(x=>x.battles)),gramClears:xs.filter(x=>x.gram!==null).length,
    grondelClears:xs.filter(x=>x.grondel!==null).length,gramFirstMedianAmongClears:med(xs.map(x=>x.gram).filter(x=>x!==null)),
    grondelFirstMedianAmongClears:med(xs.map(x=>x.grondel).filter(x=>x!==null)),meanWipes:avg(xs.map(x=>x.wipes)),
    meanQuestions:avg(xs.map(x=>x.questions)),meanLeadApSpent:avg(xs.map(x=>x.apSpentLead)),meanLeadJobFee:avg(xs.map(x=>x.gSpentLeadVisits)),
    stage7AllThreeEquipped:xs.filter(x=>Object.values(x.firstEquip).every(Boolean)).length,
    stage7AllThreeActuallyCast:xs.filter(x=>Object.values(x.firstCast).every(Boolean)).length,
    byUltimate:Object.fromEntries(['warrior_U01','knight_U01','white_mage_U01'].map(u=>[u,
      {equips:xs.filter(x=>x.firstEquip[u]).length,casts:xs.filter(x=>x.firstCast[u]).length,
        medianFirstCastAmongCasts:med(xs.map(x=>x.firstCast[u]?.battle).filter(x=>x!=null))}]))});
  const pair=(a,b,rate=null)=>{
    let onlyA=0,onlyB=0,both=0,neither=0,earlierA=0,earlierB=0,same=0;
    for(const r of rates.filter(x=>rate===null||x===rate))for(const i of seeds){
      const x=found.get([a,r,i].join(':')).grondel,y=found.get([b,r,i].join(':')).grondel;
      if(x===null&&y===null)neither++;
      else if(y===null)onlyA++;
      else if(x===null)onlyB++;
      else {both++;if(x<y)earlierA++;else if(y<x)earlierB++;else same++;}
    }
    return {a,b,rate,onlyA,onlyB,both,neither,earlierA,earlierB,same};
  };
  const paired=[[0,.5],[0,1],[.5,1]].map(([a,b])=>({...pair(a,b),byRate:rates.map(r=>pair(a,b,r))}));
  return {baseline:'dfa7d801f134be73ea74db251d0cb7a49f56b3e9',
    trial:'stage7 three-ultimate policy with earned early gear; only excess base MP for four skills changes; non-clears remain censored',
    aggregate:scales.map(scale=>({scale,...collapse(rows.filter(x=>x.scale===scale)),
      byRate:rates.map(rate=>({rate,...collapse(rows.filter(x=>x.scale===scale&&x.rate===rate))}))})),
    paired,cases:rows};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert(process.argv[2],'usage: summarize-mp-route-grid.mjs <result dir>');
  process.stdout.write(JSON.stringify(harvest(process.argv[2]),null,2)+'\n');
}
