// Retest actual #637 cohorts. Snapshot campaigns are inputs, never fabricated stages.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { liveStats } from '../difficulty-step6/profiles.mjs';
import { withFirepower } from './candidate.mjs';
import { formations } from '../star-winrate/measure.mjs';
import { expedition, legalRoute, standalone } from '../difficulty-step5/replay.mjs';
import { seedFor } from '../difficulty-step5/replay-combat.mjs';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';

const { values:v,positionals }=parseArgs({allowPositionals:true,options:Object.fromEntries(
 ['n','salt','patch','stars','sites','route','max-per-stage','rate'].map(k=>[k,{type:'string'}])
)});
const base=await loadLiveData(), n=Number(v.n??6), salt=Number(v.salt??912), routeN=Number(v.route??0), rate=Number(v.rate??80);
const arms=[['baseline',base]];
if(v.patch)arms.push(['candidate',withFirepower(base,JSON.parse(readFileSync(v.patch,'utf8'))).data]);
const views=arms.map(([name,live])=>({name,live,data:liveStats(live),rules:activeWorldEnemyCombatRules(live)}));
const stages=positionals.flatMap(p=>Object.values(JSON.parse(readFileSync(p,'utf8')).results).flatMap(r=>r.runs.flatMap(s=>s.step5Snapshots??[])));
if(!stages.length)throw Error('No restorable current campaign snapshots');
const stars=new Set((v.stars??'1,2,3,4,5,6,7').split(',').map(Number));
const ids=v.sites?.split(',');
const write=r=>console.log(JSON.stringify(r));
for(const node of base.worldRoutes.nodes.filter(x=>!x.pending&&stars.has(x.rank)&&(!ids||ids.includes(x.id)))){
 const configs=views.map(x=>({...x,waves:formations(x.data,node,n,salt)}));
 const seen=new Map();
 for(const [snapshotIndex,p] of stages.entries()){
  if(p.star!==node.rank)continue;
  const num=(seen.get(p.stage)??0)+1;seen.set(p.stage,num);
  if(num>Number(v['max-per-stage']??3))continue;
  const path=routeN?legalRoute(base,p.game,node):null;
  if(routeN&&!path) write({siteId:node.id,star:node.rank,stage:p.stage,snapshotIndex,mode:'expedition',unobserved:true,reason:'no legal departure'});
  for(const c of configs){
   for(const [role,fights] of Object.entries(c.waves)){
    for(const [i,f] of fights.entries()){
     const seed=seedFor('fire-stage',salt,node.id,role,i,snapshotIndex);
     write({arm:c.name,snapshotIndex,...standalone(c.data,p,node,f,role,seed,rate,c.rules)});
    }
   }
   for(let i=0;i<routeN&&path;i++){
    const seed=seedFor('fire-route',salt,node.id,i,snapshotIndex);
    write({arm:c.name,snapshotIndex,...expedition(c.live,p,node,seed,rate,{route:path})});
   }
  }
 }
 for(const stage of ['S0','S1','S2','S3'])if(!seen.has(stage))
  write({siteId:node.id,star:node.rank,stage,unobserved:true,reason:'no current campaign snapshot'});
}
