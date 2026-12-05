import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const dir=process.argv[2] ?? process.cwd();
const layout=process.argv[3] ?? 'map2';
const {loadData}=await import(pathToFileURL(path.join(dir,'sim/balance.mjs')));
const {LOOT_FORMULAS}=await import(pathToFileURL(path.join(dir,'game/js/loot.js')));
const d=loadData({worldLayout:layout}), {worldRoutes:cfg}=d;
const ns=new Map(cfg.nodes.map(n=>[n.key,n])), stones=new Map(cfg.stones.map(s=>[s.id,s]));
const reachable=new Map(), q=[{key:cfg.startStone,priorBattles:0,keys:[]}], pending=[];
while(q.length){
 q.sort((a,b)=>a.priorBattles-b.priorBattles||a.keys.length-b.keys.length);
 const step=q.shift(), {key,priorBattles,keys}=step;
 if (reachable.has(key)) continue;
 reachable.set(key,step);
 if (stones.has(key)) { for(const dest of stones.get(key).entries)q.push({key:dest,priorBattles,keys:[...keys,key]}); continue; }
 const n=ns.get(key); if(!n)throw new Error('Unknown '+key);
 if(n.pending){pending.push(key);continue;}
 for(const exit of n.exits)if(exit.to)q.push({key:exit.to,priorBattles:priorBattles+n.battles,keys:[...keys,key]});
}
const sources=new Map();
function add(material,n,monster,kind,seasons,floor){
 if(!material||!d.materials.has(material)||!reachable.has(n.key))return;
 const m=d.materials.get(material), dr=d.dropTables.get(n.id);
 const chance=kind==='boss-common' || kind==='bounty-exclusive' ? 1
  : kind==='boss-rare' ? LOOT_FORMULAS.boss_rare_rate : kind==='normal-common' ? dr.materialRate : dr.rareRate;
 if(!chance)return;
 const visit=reachable.get(n.key);
 const row={material,monster,kind,seasons,floor,key:n.key,node:n.name,nodeRank:n.rank,sourceRank:m.rank,
   firstCost:visit.priorBattles+n.battles,repeatCost:n.battles,path:[...visit.keys,n.key],
   perEnemyDrop:chance};
 if(!sources.has(material)) sources.set(material,[]);
 sources.get(material).push(row);
}
function drops(n,id,floor,boss=false,seasonalOverride=null){
 const m=d.monsters.get(id);if(!m)throw new Error('Unknown monster '+id);
 const season=seasonalOverride ?? m.season;
 add(m.materialCommon,n,id,boss?'boss-common':'normal-common',season,floor);
 add(m.materialRare,n,id,boss?'boss-rare':'normal-rare',season,floor);
}
for(const n of cfg.nodes){
 if(n.pending||!reachable.has(n.key))continue;
 for(const section of n.sections){
  const floor=section.floorNumbers?.[0]??1;
  if (section.formation) {
   const variants=new Map();
   for (const pattern of section.formation.patterns) {
    if (!(pattern.weight>0 && section.formation.counts[pattern.count]>0)) continue;
    for (const id of pattern.enemies) variants.set(id,'all');
    for (const [season,variant] of Object.entries(pattern.seasonal_variants??{})) {
     if(variant.chance>0)variants.set(variant.to,season);
    }
   }
   for(const [id,season] of variants) drops(n,id,floor,false,season);
  } else {
   for(const id of section.pool) {
    if(section.counts[0]===section.counts[1] && section.maxCountLevel!=null && d.monsters.get(id).fixedStats?.level>section.maxCountLevel) continue;
    drops(n,id,floor);
   }
  }
 }
 for(const [floor,b] of Object.entries(n.fixedBattles??{})){
  for(const id of b.enemies)drops(n,id,Number(floor),id===b.boss);
 }
 if(!n.fixedBattles&&n.bossId)drops(n,n.bossId,n.battles,true);
 for(const bounty of n.bounties??[]) {
   add(bounty.material,n,bounty.id,'bounty-exclusive',d.monsters.get(bounty.id).season,bounty.floors?.[0]??1);
 }
}
for(const [source, essence] of Object.entries(d.essences.conversions)) {
 for(const row of sources.get(source)??[]) {
  const newRow={...row,convertedFrom:source,material:essence,perEssence:d.essences.conversionCount};
  if(!sources.has(essence))sources.set(essence,[]);
  sources.get(essence).push(newRow);
 }
}
for(const rows of sources.values())rows.sort((a,b)=>a.firstCost-b.firstCost||a.floor-b.floor||a.key.localeCompare(b.key));
const recipes=d.recipes.filter(r=>r.workshop_rank<=3).map(r=>{
 const materials=r.materials.split('|').map(v=>{const [id,count]=v.split(':');return {id,count:Number(count),name:d.materials.get(id)?.name,def:d.materials.get(id),options:sources.get(id)??[]};});
 return {id:r.id,name:r.name,star:Number(r.workshop_rank),slot:r.slot,kind:r.weapon_type||r.armor_weight,materials,missing:materials.filter(m=>!m.options.length).map(m=>m.id),
   minFirstRouteBattles:Math.max(...materials.map(m=>m.options[0]?.firstCost??0)),forge:r.workshop_rank,derived:r.derive_from||null};
});
const missing=Object.fromEntries([...new Set(recipes.flatMap(r=>r.missing))].sort().map(id=>[id,recipes.filter(r=>r.missing.includes(id)).map(r=>r.id)]));
const byStar=[1,2,3].map(star=>{const rs=recipes.filter(r=>r.star===star);return {star,recipes:rs.length,blocked:rs.filter(r=>r.missing.length).length,bySlot:Object.fromEntries([...new Set(rs.map(r=>r.slot))].map(slot=>{const ss=rs.filter(r=>r.slot===slot);return [slot,{total:ss.length,blocked:ss.filter(r=>r.missing.length).length}];}))};});
const summary={layout,pending,pendingBehindPending:cfg.nodes.filter(n=>n.pending&&!reachable.has(n.key)).map(n=>n.key),reachable:[...reachable.keys()],byStar,missing,recipes};
if(process.argv[4])writeFileSync(process.argv[4],JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({layout,pending,pendingBehindPending:summary.pendingBehindPending,reachable:[...reachable.keys()],byStar,missing},null,2));

// A complete return loop with ordinary drops only. Includes exact authored
// formation probabilities, seasonal substitution, and the scalar weighted
// runtime pools. No elite, steal, passives, or bounty: the latter can be skipped.
if (process.env.FARM) {
 const {encounterWeights}=await import(pathToFileURL(path.join(dir,'game/js/encounter.js')));
 const seasons=d.seasons.map(s=>s.id);
 const targets=process.env.FARM.split(',');
 const merge=(a,b)=>{
  const out=Array(a.length+b.length-1).fill(0);
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)out[i+j]+=a[i]*b[j];
  return out;
 };
 function variants(n,row,season){
  if(row.worldFixedEncounter)return [{ids:row.worldFixedEncounter.enemies,bossId:row.worldFixedEncounter.boss,weight:1}];
  if(row.lastBattleIsBoss)return [{ids:[n.bossId],bossId:n.bossId,weight:1}];
  const s=row.worldEncounter ?? n, out=[];
  if(s.formation){
   for(const pat of s.formation.patterns) {
    const weight=s.formation.counts[pat.count]*pat.weight/1e4;
    const v=pat.seasonal_variants[season];
    if(v&&v.chance){const arr=[...pat.enemies];arr[v.slot]=v.to;out.push({ids:arr,weight:weight*v.chance});}
    if(!v||v.chance<1)out.push({ids:pat.enemies,weight:weight*(1-(v?.chance??0))});
   }
   return out;
  }
  const healer=id=>d.monsters.get(id).skillProfile?.skills.some(s=>s.kind==='heal');
  const solo=new Set(s.soloMonsters??[]);
  const countVariants=Math.min(5,s.counts[1])-s.counts[0]+1;
  for(let count=s.counts[0];count<=Math.min(5,s.counts[1]);count++){
   const pool=encounterWeights(d,n.id,season).map(x=>x.monster)
    .filter(m=>s.pool.includes(m.id)&&(count!==s.counts[1]||s.maxCountLevel==null||m.fixedStats?.level<=s.maxCountLevel))
    .map(m=>({id:m.id,weight:(s.weights?.[m.id]??1)*(m.season===season?(cfg.seasonalWeightMultiplier??1):1)}));
   function walk(ids,weight,done=false){
    if(done||ids.length===count){out.push({ids,weight});return;}
    const available=pool.filter(m=>(!ids.length||!solo.has(m.id))&&(ids.filter(healer).length<(cfg.maxHealersPerBattle??Infinity)||!healer(m.id)));
    if(!available.length){out.push({ids,weight});return;}
    const sum=available.reduce((sum,m)=>sum+m.weight,0);
    for(const {id,weight:w} of available)walk([...ids,id],weight*w/sum,solo.has(id));
   }
   walk([],1/countVariants);
  }
  return out;
 }
 const farm=[];
 for(const n of cfg.nodes.filter(n=>!n.pending&&reachable.has(n.key))) {
  if(!targets.some(id=>sources.get(id)?.some(s=>s.key===n.key)))continue;
  const rows=d.dungeonFloors.filter(r=>r.dungeonId===n.id);
  const dt=d.dropTables.get(n.id);
  for(const season of seasons){
   const levels=rows.map(row=>variants(n,row,season));
   for(const id of targets){
    if(!sources.get(id)?.some(s=>s.key===n.key&&s.kind!=='bounty-exclusive'))continue;
    const converted=d.essenceDefs.has(id), goal=converted?d.essences.conversionCount:1;
    const isSource=source=>Boolean(source&&(converted?d.essences.conversions[source]===id:source===id));
    const perBattle=levels.map(vs=>{
     const pmf=Array(20).fill(0);
     for(const v of vs){
      let each=[1];for(const mob of v.ids){
       const m=d.monsters.get(mob), isBoss=mob===v.bossId;
       if(isSource(m.materialCommon)){
        if(isBoss){
         const [min,max]=LOOT_FORMULAS.boss_common_materials;
         each=merge(each,[...Array(min).fill(0),...Array(max-min+1).fill(1/(max-min+1))]);
        }else each=merge(each,[1-dt.materialRate,dt.materialRate]);
       }
       if(isSource(m.materialRare)){
        const rate=isBoss?LOOT_FORMULAS.boss_rare_rate:dt.rareRate;
        each=merge(each,[1-rate,rate]);
       }
      }
      each.forEach((p,count)=>{pmf[count]+=v.weight*p;});
     }
     return pmf;
    });
    const pmf=perBattle.reduce(merge,[1]);
    const expected=pmf.reduce((total,p,count)=>total+p*count,0);
    const chance=1-pmf[0];
    const presents = m => isSource(m.materialCommon) || isSource(m.materialRare);
    const perFloorEncounter = levels.map(vs => Number(vs.reduce((p, v) => p + (v.ids.some(mid => presents(d.monsters.get(mid))) ? v.weight : 0), 0).toFixed(5)));
    const perRunEncounter = 1 - perFloorEncounter.reduce((not, p) => not * (1 - p), 1);
    if (chance>1e-6) farm.push({id,goal,key:n.key,season,battles:n.battles,
      perFloorEncounter,perRunEncounter:Number(perRunEncounter.toFixed(5)),
      expected:Number(expected.toFixed(5)),atLeastOne:Number(chance.toFixed(5)),
      expectedRunsForFirstRawDrop:Number((1/chance).toFixed(2)),
      expectedBattlesForFirstRawDrop:Number((n.battles/chance).toFixed(2)),
      atLeastGoal:Number(pmf.slice(goal).reduce((a,b)=>a+b,0).toFixed(5)),
      meanEquivalentRuns:Number((goal/expected).toFixed(2))});
   }
  }
 }
 if(process.env.FARM_RESULT)writeFileSync(process.env.FARM_RESULT,JSON.stringify(farm,null,2)+'\n');
 else console.log(JSON.stringify(farm,null,2));
}
