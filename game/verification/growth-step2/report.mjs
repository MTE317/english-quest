import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {summarize} from '../growth-step1/curve.mjs';

const statKeys=['lv','hp','mp','str','mag','mnd'];
const staticBoss='map5_null_azravel';
const summ=xs=>summarize(xs.filter(Number.isFinite));
const med=xs=>summ(xs)?.median??null;
const counts=(r,field)=>r.filter(x=>x[field]).length;
const categories=['ordinary','boss','other'];
const average=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null;
const loadout=(b,star)=>b?.loadout?.flatMap(x=>Object.values(x.equipment??{})).filter(g=>g?.star>=star).length;
const qp=(rows, key)=>summ(rows.map(x=>x?.[key]));
export function collect(files,{expected}={}){
 const arms=new Map();
 for(const [name,doc] of Object.entries(files)){
  for(const [profile,arm] of Object.entries(doc.results)){
   const mode=doc.step2GearFlow??(name.includes('-feather')?'early-feather':'observe');
   const key=doc.arm??(mode==='early-feather'?doc.step2Xp+'-feather':mode==='prepared-feather'?doc.step2Xp+'-prepared-feather':doc.step2Xp);
   assert.match(key,/^[A-EP](?:-(?:prepared-)?feather)?$/);
   const label=expected?.every(x=>!x.includes('/')) ? key : profile+'/'+key;
   const item=arms.get(label)??{profile,key,rows:new Map(),commits:new Set()};
   if(doc.commit)item.commits.add(doc.commit);
   for(const run of arm.runs){
    assert.ok(!item.rows.has(run.seedIndex),`duplicate seed ${label}/${run.seedIndex}`);
    item.rows.set(run.seedIndex,{run,limit:doc.limit});
   }
   arms.set(label,item);
  }
 }
 if(expected){
  assert.deepEqual([...arms.keys()].sort(),[...expected].sort());
  for(const [name,g] of arms){
   assert.deepEqual([...g.rows.keys()].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1),name);
   assert.ok([...g.rows.values()].every(x=>x.limit===300),'fixed horizon: '+name);
   assert.equal(g.commits.size,1,'single commit per arm');
  }
 }
 return arms;
}
function summarizeArm(rows){
 const r=rows.map(x=>x.run);
 const finals=r.map(x=>x.publicAudit.bosses.filter(b=>b.id===staticBoss));
 const byStar=Object.fromEntries(Array.from({length:7},(_,i)=>{
  const star=i+1, entry=r.map(x=>x.firstByStar[star]),firstBoss=r.map(x=>x.publicAudit.bosses.find(x=>x.star===star)),
   victoriousBoss=r.map(x=>x.publicAudit.bosses.find(x=>x.star===star&&x.outcome==='win')),gear=r.map(x=>x.publicAudit.firstUpdateByStar[star]);
  const stages=Object.fromEntries(categories.map(cat=>{
   const xs=r.flatMap(x=>x.step2.byStar[star]?.[cat]??[]);
   return [cat,{fights:xs.length,wins:counts(xs,'win'),questions:qp(xs,'asked'),rounds:qp(xs,'rounds'),
    xpPerMember:summ(xs.map(x=>med(x.xp)))}];
  }));
  return [star,{entry:entry.filter(Boolean).length,entryBattle:qp(entry,'battle'),entryQuestions:qp(entry,'questions'),
   entryStats:Object.fromEntries(statKeys.map(k=>[k,summ(entry.map(x=>med((x?.step2Stats??[]).map(m=>m[k]))))])),
   firstBoss:firstBoss.filter(Boolean).length,firstBossLv:summ(firstBoss.map(x=>med(x?.levels??[]))),firstBossBattle:qp(firstBoss,'battle'),
   victory:victoriousBoss.filter(Boolean).length,victoryLv:summ(victoriousBoss.map(x=>med(x?.levels??[]))),victoryBattle:qp(victoriousBoss,'battle'),
   equipped:gear.filter(Boolean).length,equippedBattle:qp(gear,'battle'),stages}];
 }));
 const ten=r.flatMap(x=>x.step2.checkpoints.map((p,i)=>{
  const prior=x.step2.checkpoints[i-1],previous=prior?med(prior.stats.map(y=>y.lv)):1;
  return {star:p.star,gain:med(p.stats.map(y=>y.lv))-previous};
 }));
 return {n:r.length,battles:qp(r,'battles'),questions:qp(r,'asked'),wipes:qp(r,'wipes'),expeditions:qp(r,'trips'),retreats:qp(r,'retreats'),
  wins:qp(r,'wins'),lowStarReturns:r.map(x=>({seed:x.seedIndex,
   fightsAfterFirstAtNextStar:Object.fromEntries(Array.from({length:6},(_,i)=>{
    const star=i+1,cut=x.firstByStar[star+1]?.battle;
    return [star,cut==null?null:categories.flatMap(cat=>x.step2.byStar[star]?.[cat]??[]).filter(z=>z.battle>cut).length];
   }))})),
  guards:qp(r.map(x=>x.policy),'defends'),brews:qp(r.map(x=>x.policy),'brewed'),
  finalBossReached:finals.filter(x=>x.length).length,finalBossWon:finals.filter(x=>x.some(y=>y.outcome==='win')).length,
  wornAtFirstFinals:finals.filter(x=>loadout(x[0],7)>0).length,
  levelPer10:summ(ten.map(x=>x.gain)),levelPer10ByStar:Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,summ(ten.filter(x=>x.star===i+1).map(x=>x.gain))])),
  byStar,gearFlow:r.map(x=>({seed:x.seedIndex,...x.gearFlow})),
  halt:r.map(x=>x.halt)};
}
export function report(groups){
 const result={};
 for(const [label,{profile,key,rows}] of groups){
  const base=groups.get(profile+'/A')??groups.get('A');
  const ordered=[...rows.values()];
  const out={profile,key,...summarizeArm(ordered)};
  if(base)out.paired={
   questions:summ(ordered.map(x=>base.rows.has(x.run.seedIndex)?x.run.asked-base.rows.get(x.run.seedIndex).run.asked:null)),
   wipes:summ(ordered.map(x=>base.rows.has(x.run.seedIndex)?x.run.wipes-base.rows.get(x.run.seedIndex).run.wipes:null)),
   reached7Fight:summ(ordered.map(x=>{
    const a=x.run.firstByStar[7],b=base.rows.get(x.run.seedIndex)?.run.firstByStar[7];return a&&b?a.battle-b.battle:null;
   })),
  };
  result[label]=out;
 }
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const files=Object.fromEntries(process.argv.slice(2).map(p=>[p,JSON.parse(readFileSync(p,'utf8'))]));
 const expected=process.env.EQ_STEP2_REQUIRE_ARMS?.split(',');
 console.log(JSON.stringify(report(collect(files,{expected})),null,2));
}
