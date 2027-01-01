// Verification only: enumerate positively weighted authored cases, then select
// deterministic representatives covering every actual site/species/role/size.
import assert from 'node:assert/strict';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {applyFormationChanges} from '../../js/enemy-profile-v1.js';
import {addRareEncounter,rareHabitatId} from '../../js/rare-species.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
const ROLES=['normal','strong','midboss','boss','bounty'];
const key=(...a)=>JSON.stringify(a);
function midpoint(rows,index,weight){
 const total=rows.reduce((n,r)=>n+weight(r),0);
 assert(total>0&&weight(rows[index])>0);
 return (rows.slice(0,index).reduce((n,r)=>n+weight(r),0)+weight(rows[index])/2)/total;
}
function rng(...values){let i=0;return()=>{assert(i<values.length,'unexpected encounter RNG');return values[i++];};}
export function coveredRoster(d,star,{siteData,caseSeed,draws,scope='screen'}){
 assert(['screen','all','rare'].includes(scope));
 const candidates=[];
 const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.id.localeCompare(b.id));
 for(const n of nodes){
  const data=siteData(n),rows=structuredClone(d.dungeonFloors.filter(x=>x.dungeonId===n.id)).sort((a,b)=>a.floor-b.floor);
  const add=(row,enemies,kind,identity,probability)=>{
   const role=ROLES[Math.max(...enemies.map(e=>ROLES.indexOf(currentEncounterRole(d,e))))];
   assert(role);const ids=enemies.map(e=>e.monsterId);
   const tags=[...new Set([key(n.id,'floor',row.floor,role),key(n.id,'role',role,'size',ids.length),...ids.map(id=>key(n.id,'enemy',role,id)),...(kind==='fixed'?[key(n.id,'fixed',row.floor)]:[]),...(kind==='bounty'?[key(n.id,'bounty',ids[0],ids.length)]:[])])];
   candidates.push({n,row,enemies,role,kind,identity,probability,tags});
  };
  for(const row of rows){
   applyFormationChanges(row);
   if(row.worldFixedEncounter){add(row,makeEncounter(data,n.id,row.floor,()=>{throw Error('fixed RNG');},{rowOverride:row}),'fixed','fixed',1);continue;}
   const f=row.worldEncounter?.formation;if(!f)continue;
   const counts=Object.entries(f.counts).filter(([,w])=>w>0),countTotal=counts.reduce((s,[,w])=>s+w,0);
   for(const [ci,[count,cw]] of counts.entries()){
    const patterns=f.patterns.filter(p=>p.count===Number(count)),den=patterns.reduce((s,p)=>s+p.weight,0);
    for(const [pi,p] of patterns.entries())if(p.weight>0){
     const enemies=makeEncounter(data,n.id,row.floor,rng(midpoint(counts,ci,c=>c[1]),midpoint(patterns,pi,p=>p.weight)),{rowOverride:row});
     assert.deepEqual(enemies.map(e=>e.monsterId),p.enemies);assert.equal(enemies[0].formationId,p.id);
     add(row,enemies,'field',p.id,cw/countTotal*p.weight/den);
    }
   }
   for(const o of n.bounties??[])if(o.floors.includes(row.floor)){
    const sizes=Object.entries(o.escortCounts).filter(([,w])=>w>0),sizeTotal=sizes.reduce((s,[,w])=>s+w,0);
    for(const [si,[size,sw]] of sizes.entries()){
     const configs=data.worldEnemyRedesign.bountyEscorts[[n.key,o.id,row.floor,'all',size].join('|')];assert(configs?.length);
     const den=configs.reduce((s,p)=>s+p[1],0);
     for(const [ci,[ids,w]] of configs.entries())if(w>0){
      const offer=makeWorldBountyOffer(data,n.id,row,o,'all',rng(midpoint(sizes,si,x=>x[1]),midpoint(configs,ci,x=>x[1])));
      assert.deepEqual(offer.enemies.map(e=>e.monsterId),[o.id,...ids]);
      add(row,offer.enemies,'bounty',key(o.id,size,ci),sw/sizeTotal*w/den);
     }
    }
   }
  }
 }
 if(scope==='rare'){
  const cases=[];for(const n of nodes){
   if(!rareHabitatId(d,n.id))continue;
   const source=candidates.filter(r=>r.n.id===n.id&&r.kind==='field'&&r.role==='normal').sort((a,b)=>b.probability-a.probability)[0];
   assert(source,'no eligible normal formation for rare '+n.id);const enemies=structuredClone(source.enemies);
   addRareEncounter({rareVersion:1,dungeonId:n.id,worldVisit:1,floor:source.row.floor,battleIndex:0},enemies,e=>currentEncounterRole(d,e),()=>0);
   assert.equal(enemies.filter(e=>e.rare).length,1);
   cases.push({...source,enemies,role:'rare',kind:'rare',identity:key('rare',source.identity,rareHabitatId(d,n.id)),probability:null});
  }
  return {summary:{star,scope,sites:cases.length,chosen:cases.length,rareSpecies:[...new Set(cases.flatMap(r=>r.enemies.filter(e=>e.rare).map(e=>e.monsterId)))]},cases:cases.flatMap(r=>Array.from({length:draws},(_,trial)=>({...r,trial,seed:caseSeed(r.n.id,r.row.floor,r.kind,r.identity,trial)})))};
 }
 const universe=new Set(candidates.flatMap(r=>r.tags));const chosen=[];
 if(scope==='all')chosen.push(...candidates);
 else{
  const uncovered=new Set(universe),available=new Set(candidates);
  while(uncovered.size){
   let best=null,score=0;
   for(const r of available){const gain=r.tags.filter(t=>uncovered.has(t)).length;
    if(gain>score||(gain===score&&gain>0&&r.probability>best.probability)){best=r;score=gain;}}
   assert(best&&score);available.delete(best);chosen.push(best);for(const t of best.tags)uncovered.delete(t);
  }
 }
 assert.deepEqual(new Set(chosen.flatMap(r=>r.tags)),universe);
 const countBy=(rows,k)=>Object.fromEntries([...new Set(rows.map(x=>x[k]))].sort().map(v=>[v,rows.filter(x=>x[k]===v).length]));
 const unique=(rows)=>new Set(rows.flatMap(r=>r.enemies.map(e=>e.monsterId))).size;
 const placements=(rows)=>new Set(rows.flatMap(r=>r.enemies.map(e=>key(r.n.id,e.monsterId)))).size;
 const summary={star,scope,sites:nodes.length,enemyIds:unique(candidates),siteEnemyPairs:placements(candidates),eligible:candidates.length,chosen:chosen.length,coverageTags:universe.size,eligibleRoles:countBy(candidates,'role'),chosenRoles:countBy(chosen,'role'),chosenEnemyIds:unique(chosen),chosenSiteEnemyPairs:placements(chosen)};
 return {summary,cases:chosen.flatMap(r=>Array.from({length:draws},(_,trial)=>({...r,trial,seed:caseSeed(r.n.id,r.row.floor,r.kind,r.identity,trial)})))};
}
