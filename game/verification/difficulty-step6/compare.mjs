// Matched S0–S4 party and battle seeds, actual encounter rolls and native expedition.
import assert from 'node:assert/strict';
import {createWriteStream,readFileSync} from 'node:fs';
import {once} from 'node:events';
import {parseArgs} from 'node:util';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots,standalone,expedition,legalRoute} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {snapshotPairKey} from './compare-summary.mjs';
import {applyCandidates,liveStats} from './profiles.mjs';

const options=Object.fromEntries(['stars','sites','roles','stages','profiles','compositions','accuracy','seed-count','route-seeds','salt','max-parties','shard-index','shard-count','out'].map(x=>[x,{type:'string'}]));
options['challenge-target-bounty']={type:'boolean',default:false};
const {positionals,values:v}=parseArgs({allowPositionals:true,options});
assert(positionals.length===2&&v.out,'Pass snapshots.jsonl.gz arms.json --out trials.jsonl');
const [snapshotPath,armsPath]=positionals;
const cfg=JSON.parse(readFileSync(armsPath,'utf8'));
assert(Object.keys(cfg).length>0&&!('baseline' in cfg),'Provide named candidate arms, without a baseline key');
const number=(name,def,min=1)=>{const n=Number(v[name]??def);assert(Number.isSafeInteger(n)&&n>=min,`Invalid ${name}`);return n;};
const list=(name,def)=>new Set((v[name]??def).split(',').filter(Boolean));
const stars=list('stars','1,2,3,4,5,6,7'),sites=list('sites',''),stages=list('stages','S0,S1,S2,S3,S4'),profiles=list('profiles','standard'),compositions=list('compositions','balanced');
const roles=list('roles','normal,strong,midboss,boss,bounty');
assert([...roles].every(r=>['normal','strong','midboss','boss','bounty'].includes(r)));
const accuracy=number('accuracy',80),seedCount=number('seed-count',8,0), routeSeeds=number('route-seeds',0,0), salt=number('salt',0,0);
const maxParties=number('max-parties',1000), shard=number('shard-index',0,0),shards=number('shard-count',1);
assert([60,80,100].includes(accuracy)&&shard<shards&&(seedCount||routeSeeds));
const live=await loadLiveData(),rules=activeWorldEnemyCombatRules(live);
const definitions=[{name:'baseline',live},...Object.entries(cfg).map(([name,patch])=>({name,live:applyCandidates(live,patch).data}))];
const selected=readSnapshots(snapshotPath).filter(s=>stars.has(String(s.star))&&stages.has(s.stage)&&profiles.has(s.profile)&&compositions.has(s.composition)&&!s.diary);
const counts=new Map(),ordinal=new Map(selected.map((p,i)=>[p,i]));
const snapshots=selected.filter(s=>{
 const key=[s.star,s.stage,s.profile,s.composition].join(':'); const n=counts.get(key)??0;
 if(n>=maxParties)return false;
 counts.set(key,n+1);return true;
});
assert(snapshots.length,'No matching observed states');
const nodes=live.worldRoutes.nodes.filter(n=>!n.pending&&(!sites.size||sites.has(n.id))&&stars.has(String(n.rank)));
assert(nodes.length&&(!sites.size||sites.size===nodes.length),'Unknown published site or wrong star');
const signature=f=>JSON.stringify([f.seed,f.season,f.floor,f.foes.map(e=>[e.monsterId,e.eliteId,e.lv])]);
const prepare=(d,n)=>seedCount?formations(d,n,seedCount,salt):{};
const arms=definitions.map(x=>({...x,data:liveStats(x.live)}));
const out=createWriteStream(v.out,{flags:'wx'});
async function write(row){if(!out.write(JSON.stringify(row)+'\n'))await once(out,'drain');}
let index=0,rows=0;
for(const node of nodes){
 const waves=arms.map(a=>prepare(a.data,node));
 for(const role of roles){
  const expect=(waves[0][role]??[]).map(signature);
  for(const variant of waves)assert.deepEqual((variant[role]??[]).map(signature),expect,`${node.id} ${role}: Candidate changed encounter selection`);
 }
 for(const p of snapshots.filter(s=>s.star===node.rank)){
  if(index++%shards!==shard)continue;
  for(const role of roles)for(const [i,f] of (waves[0][role]??[]).entries()){
   const seed=seedFor('step6',salt,node.id,role,i), key=snapshotPairKey(node.id,p,ordinal.get(p),role,seed);
   for(const [j,a] of arms.entries()){
    await write({arm:a.name,pair:key,...standalone(a.data,p,node,waves[j][role][i],role,seed,accuracy,rules)});rows++;
   }
  }
  const route=routeSeeds?legalRoute(live,p.game,node):null;
  for(let i=0;i<routeSeeds&&route;i++){
   const seed=seedFor('step6-route',salt,node.id,i), key=snapshotPairKey(node.id,p,ordinal.get(p),'route',seed);
   for(const a of arms){
    const x=expedition(a.live,p,node,seed,accuracy,{route,challengeTargetBounty:v['challenge-target-bounty']});
    if(!x.unobserved){await write({arm:a.name,pair:key,...x});rows++;}
   }
  }
 }
}
out.end();await once(out,'finish');assert(rows,'No measured trials');console.log(JSON.stringify({rows,matchedStates:snapshots.length,arms:arms.map(a=>a.name),salt}));
