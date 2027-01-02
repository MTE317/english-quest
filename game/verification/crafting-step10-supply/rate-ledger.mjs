// Exact configured per-attempt rates: not natural encounter-weighted estimates.
import {CRAFT_MATERIAL_ROWS,CRAFT_DROP_ROWS,CRAFT_RARE_ROWS} from '../../js/crafting-loot-v1-data.js';
import {LEGEND_DROPS} from '../../js/boss-crafting-v1-data.js';
const stats=xs=>{const a=xs.slice().sort((a,b)=>a-b),n=a.length;return {n,mean:a.reduce((x,y)=>x+y,0)/n,median:(a[(n-1)>>1]+a[n>>1])/2,p90:a[Math.ceil(n*.9)-1],minimum:a[0],maximum:a.at(-1)};};
const byStar=Array.from({length:12},(_,i)=>{
 const star=i+1,rows=CRAFT_DROP_ROWS.filter(r=>r[1]===star);
 return {star,placementEnemyRows:rows.length,common:stats(rows.map(r=>r[4])),rare:stats(rows.map(r=>r[5])),searchRare:stats(rows.map(r=>Math.min(.9,r[5]*2))),sharedRows:rows.filter(r=>r[6]).length,commonIds:new Set(rows.map(r=>r[2])).size,rareIds:new Set(rows.map(r=>r[3])).size};
});
const sources=new Set(CRAFT_DROP_ROWS.flatMap(r=>[r[2],r[3]]));
for(const [, , ,type,payload] of CRAFT_RARE_ROWS)if(type==='equipment'){sources.add(payload[0]);for(const id of payload[1])sources.add(id);}
for(const r of LEGEND_DROPS)sources.add(r.id);
const fresh=[...CRAFT_MATERIAL_ROWS.map(r=>r[0]),...LEGEND_DROPS.map(r=>r.id)];
console.log(JSON.stringify({mode:'immutable configured rates, equal-weight enemy-ID/star rows, no occurrence weighting',rowCount:CRAFT_DROP_ROWS.length,rareHabitats:CRAFT_RARE_ROWS.length,legendSources:LEGEND_DROPS.length,newMaterialCount:fresh.length,newMaterialIdsWithoutConfiguredSource:fresh.filter(i=>!sources.has(i)),byStar},null,2));
