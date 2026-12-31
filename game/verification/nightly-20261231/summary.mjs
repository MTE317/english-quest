// Small auditable, finite-only aggregation for independently repeatable runs.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
export function wilson(wins,n,z=1.959963984540054){
 assert(Number.isSafeInteger(wins)&&Number.isSafeInteger(n)&&wins>=0&&wins<=n);
 if(!n)return null;
 const p=wins/n,den=1+z*z/n,center=(p+z*z/(2*n))/den,r=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;
 return [Math.max(0,center-r),Math.min(1,center+r)];
}
export function quantile(values,q){
 assert(q>=0&&q<=1);
 if(!values.length)return null;
 assert(values.every(Number.isFinite),'nonfinite observation');
 const x=[...values].sort((a,b)=>a-b),i=(x.length-1)*q,lo=Math.floor(i);
 return x[lo]+(x[Math.ceil(i)]-x[lo])*(i-lo);
}
function numeric(rows,key){return rows.map(r=>r[key]).filter(n=>n!==undefined&&n!==null);}
const counts=(rows,key)=>rows.reduce((n,r)=>n+(r[key]??0),0);
export function distribution(values){
 if(!values.length)return null;
 assert(values.every(Number.isFinite),'nonfinite observation');
 return {n:values.length,mean:values.reduce((a,b)=>a+b,0)/values.length,median:quantile(values,.5),p90:quantile(values,.9)};
}
function group(rows,keyOf,make){
 const groups=new Map();
 for(const row of rows){const k=keyOf(row);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(row);}
 return Object.fromEntries([...groups].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true})).map(([k,v])=>[k,make(v)]));
}
const caseKey=r=>[r.star,r.mode,r.accuracy,r.site,r.floor,r.seed].join('/');
export function summarizeBattles(rows){
 assert(rows.length,'no battles');
 assert.equal(new Set(rows.map(caseKey)).size,rows.length,'duplicate case IDs');
 const calc=rs=>{
  const wins=rs.filter(r=>r.outcome==='win').length,losses=rs.filter(r=>r.outcome==='lose'||r.outcome==='loss'||r.outcome==='defeat').length,other=rs.length-wins-losses;
  return {n:rs.length,wins,losses,other,notWin:rs.length-wins,wilson: wilson(wins,rs.length),winRate:wins/rs.length,
   outcomes:group(rs,r=>r.outcome,v=>v.length),
   ...Object.fromEntries(['rounds','questions','hpSpent','mpSpent','endingKnockouts','enemyActions','itemsUsed','incoming','outgoing'].map(k=>[k,distribution(numeric(rs,k))])),
   blocked:counts(rs,'blocked')};
 };
 return {overall:calc(rows),byStarArmAccuracyRole:group(rows,r=>[r.star,r.mode,r.accuracy,r.role].join('/'),calc),bySite:group(rows,r=>[r.star,r.site,r.mode,r.accuracy,r.role].join('/'),calc)};
}
export function summarizeCampaign(rows){
 const trips=rows.filter(r=>r.type==='trip'),blocks=rows.filter(r=>r.type==='blocked'),summary=rows.filter(r=>r.type==='summary').at(-1)??null;
 assert(trips.every((r,i)=>r.trip===i+1),'duplicate/missing trip');
 const calc=rs=>({trips:rs.length,clears:rs.filter(r=>r.outcome==='clear').length,wipes:rs.filter(r=>r.wiped).length,retreats:rs.filter(r=>['retreat','scout'].includes(r.outcome)).length,battles:counts(rs,'battles'),wins:counts(rs,'won'),questions:counts(rs,'q'),goldDelta:counts(rs,'goldDelta'),xp:counts(rs,'awardedXp'),ap:counts(rs,'apRetained'),gearDrawn:counts(rs,'drawnGear'),gearBanked:counts(rs,'retainedGear'),magicCrafted:rs.reduce((n,r)=>n+(r.spentTown?.magicCrafted??0),0),supplyUse:rs.reduce((o,r)=>{for(const [id,n] of Object.entries(r.itemUse??{}))o[id]=(o[id]??0)+n;return o;},{}),lootSearchTrips:rs.filter(r=>r.effects?.includes('loot_search')).length});
 return {overall:calc(trips),byStar:group(trips,r=>String(r.star),calc),blocked:blocks.length,stop:summary?.cutoff??'unfinished',last:summary?{trip:summary.trip,lvs:summary.lvs,gold:summary.gold,reached:summary.reached,finalBossStar:summary.finalBossStar,complete:summary.complete,totals:summary.totals}:null};
}
export function compareBattles(a,b){
 const ma=new Map(a.map(r=>[caseKey(r),r])),mb=new Map(b.map(r=>[caseKey(r),r]));
 assert.equal(ma.size,a.length);assert.equal(mb.size,b.length);
 assert.deepEqual([...ma.keys()].sort(),[...mb.keys()].sort(),'incompatible or missing cases, no unpaired comparison');
 const pairs=[...ma].map(([id,r])=>{const next=mb.get(id);assert.deepEqual(r.enemies,next.enemies,'formation changed; not a fixed-encounter comparison');return {before:r,after:next};});
 const calc=rs=>({n:rs.length,winBefore:rs.filter(({before})=>before.outcome==='win').length,winAfter:rs.filter(({after})=>after.outcome==='win').length,lossToWin:rs.filter(({before,after})=>before.outcome!=='win'&&after.outcome==='win').length,winToLoss:rs.filter(({before,after})=>before.outcome==='win'&&after.outcome!=='win').length,questionsDelta:distribution(rs.map(({before,after})=>after.questions-before.questions)),mpDelta:distribution(rs.map(({before,after})=>after.mpSpent-before.mpSpent))});
 return {overall:calc(pairs),byStarAccuracyRole:group(pairs,({before:r})=>[r.star,r.accuracy,r.role].join('/'),calc)};
}
function load(dir){
 const man=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
 const rows=readFileSync(join(dir,'raw.jsonl'),'utf8').split('\n').filter(Boolean).map(JSON.parse);
 return {man,rows};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dirs=process.argv.slice(2);assert(dirs.length===1||dirs.length===2,'supply one or two directories');
 const a=load(dirs[0]);
 if(dirs.length===2){
  const b=load(dirs[1]);assert(a.man.mode==='battle'&&b.man.mode==='battle');assert.equal(a.man.status,'complete');assert.equal(b.man.status,'complete');
  console.log(JSON.stringify({before:a.man,after:b.man,comparison:compareBattles(a.rows,b.rows)},null,2));
 }else console.log(JSON.stringify({manifest:a.man,summary:a.man.mode==='battle'?summarizeBattles(a.rows):summarizeCampaign(a.rows)},null,2));
}
