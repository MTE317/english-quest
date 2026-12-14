// Collect only real observations. Missing routes/outcomes remain unobserved.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {focus} from './campaign-policy.mjs';

const [dir,out,commits]=process.argv.slice(2);
assert(dir&&out&&commits,'usage: campaign-report.mjs RAW_DIR OUT_DIR COMMIT[,COMMIT]');
const refs=new Set(commits.split(','));
for(const ref of refs)assert.match(ref,/^[a-f0-9]{40}$/);
const cols=['shard','commit','arm','mode','policy','composition','accuracy','target','seed','limit','site','star','started',
 'finalReached','finalKilled','fights','questions','rounds','wipes','expeditions','expeditionsCleared','bossAttempts','bossWins',
 'firstBattle','firstArrivalLevel','startHpPct','startMpPct','endHpPct','endMpPct','gearUpdates','applied','successfulEffects','goldSpent','materials','itemsProduced',
 'itemsActivated','itemDamage','skillActivations','ended'];
const amt=(xs,f=x=>x)=>xs.reduce((sum,row)=>sum+f(row),0);
const sumObj=(xs)=>{const m={};for(const row of xs)for(const [k,n] of Object.entries(row??{}))m[k]=(m[k]??0)+n;return m;};
const pct=(xs,k)=>{const denom=amt(xs,x=>x[k+2]);return denom?amt(xs,x=>x[k])/denom:null;};
const found=new Set(),rows=[];
for(const shard of readdirSync(dir).filter(f=>f.endsWith('.json')).sort()){
 const raw=JSON.parse(readFileSync(join(dir,shard)));
 assert(refs.has(raw.commit),shard+': unexpected commit');
 for(const [policy,data] of Object.entries(raw.results))for(const [i,r] of data.runs.entries()){
  const n=r.naturalAcceptance, info=r.step7, arm=info.arm;
  assert.equal(r.seedIndex,raw.seedStart+i);
  assert.equal(r.campaignSeed,Math.imul(r.seedIndex,0x9e3779b1)>>>0);
  assert.equal(n.fights.length,r.battles);
  assert.equal(amt(n.fights,x=>x.questions),r.asked);
  assert(['A','B','C','D'].includes(arm));
  assert(arm!=='A'||info.spend.length===0&&info.actions.length===0&&info.applications.length===0);
  assert(arm!=='D'||info.spend.every(s=>Object.keys(s.materials).length===0)&&info.actions.length===0);
  const target=raw.economyStep4.optional??'main', composition=n.composition, accuracy=data.rate, seed=r.seedIndex;
  const mode=info.mode??'all';
  const key=JSON.stringify([arm,mode,policy,target,composition,accuracy,seed,raw.limit]);
  assert(!found.has(key),shard+': duplicate comparison key '+key);found.add(key);
  const atStar=Array.from({length:7},(_,i)=>'star_'+(i+1));
  for(const site of ['all',...atStar,...Object.keys(focus)]){
   const all=site==='all', star=site.startsWith('star_')?Number(site.slice(5)):null;
   const under=f=>all||(star?f.star===star:f.site===site);
   const fs=n.fights.filter(under);
   const trips=new Set(fs.map(f=>f.trip));
   const clears=new Set(n.clears.filter(under).map(f=>f.trip));
   const bas=r.route.filter(x=>trips.has(x.trip)&&x.result==='wipe'&&(all||under(n.fights.findLast(f=>f.trip===x.trip)??{}))).length;
   const bs=fs.filter(x=>x.role==='boss'||x.role==='midboss');
   const gs=n.gearUpdates.filter(g=>g.type==='equip'&&!g.starter&&(all||fs.some(f=>f.star===g.star&&f.trip===g.trip)));
   const actions=info.actions.filter(under);
   const applications=info.applications.filter(under);
   const spend=info.spend.filter(x=>all||(star?x.star===star:x.goal===site));
   const skills=r.economyStep4.activatedByStar;
   const skill=all?amt(Object.values(skills),v=>amt(Object.values(v))):star?amt(Object.values(skills[star]??{})):null;
   const arrival=star?n.arrival[star]:null;
   const firstArrivalLevel=arrival?.levels?.length?amt(arrival.levels)/arrival.levels.length:null;
   rows.push({shard,commit:raw.commit,arm,mode,policy,composition,accuracy,target,seed,limit:raw.limit,site,star:star??(all?null:fs[0]?.star),
    started:fs.length>0,finalReached:fs.some(f=>f.finalBoss),finalKilled:fs.some(f=>f.finalBoss&&f.result==='win'),
    fights:fs.length,questions:amt(fs,x=>x.questions),rounds:amt(fs,x=>x.rounds),wipes:all?r.wipes:bas,
    expeditions:trips.size,expeditionsCleared:clears.size,bossAttempts:bs.length,bossWins:bs.filter(f=>f.result==='win').length,
    firstBattle:arrival?.battle??fs[0]?.battle??null,firstArrivalLevel,startHpPct:fs.length?pct(fs[0].before,0):null,startMpPct:fs.length?pct(fs[0].before,1):null,
    endHpPct:fs.length?pct(fs.at(-1).after,0):null,endMpPct:fs.length?pct(fs.at(-1).after,1):null,
    gearUpdates:gs.length,applied:applications.length,successfulEffects:actions.filter(x=>x.hpRemoved>0||x.values.some(Boolean)).length,
    goldSpent:amt(spend,x=>x.cost),materials:sumObj(spend.map(x=>x.materials)),
    itemsProduced:amt(spend,x=>x.produced),itemsActivated:actions.length,itemDamage:amt(actions,x=>x.hpRemoved),skillActivations:skill,ended:r.censor});
  }
 }
}
assert(rows.length);
const quote=(v)=>v==null?'':'"'+(typeof v==='object'?JSON.stringify(v):String(v)).replaceAll('"','""')+'"';
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'campaigns.csv'),cols.join(',')+'\n'+rows.map(r=>cols.map(c=>quote(r[c])).join(',')).join('\n')+'\n');
console.log(JSON.stringify({campaigns:found.size,siteRows:rows.length,observed:rows.filter(x=>x.started).length}));
