// Verification-only: determine whether named strong foes or bounties can move
// the S0–S4 curve without changing anything else in their encounters.
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {makeEnemy} from '../../js/battle.js';
import {formations,run} from './measure.mjs';
const [out='/tmp',sample='12',seed='2718',variant='attack']=process.argv.slice(2);
assert(['attack','initiative','confirm','confirm-initiative','route-review','route-review-initiative'].includes(variant));
const confirm=variant.startsWith('confirm');
const routeOnly=variant.startsWith('route-review');
const spdFactor=['initiative','confirm-initiative','route-review-initiative'].includes(variant)?1.25:1;
const n=Number(sample), salt=Number(seed);
assert(Number.isSafeInteger(n)&&n>=1&&Number.isSafeInteger(salt));
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin);
const roles=['strong','bounty'];
const enemies={};
for(const row of measureSupply(live).filter(x=>x.star===1)){
  for(const id of new Set([...Object.keys(row.foes),...Object.keys(row.bountyFoes)])){
    const role=live.monsterMaterialDrops.drops.get(id)?.role;
    if(!roles.includes(role)) continue;
    const e=makeEnemy(d,id,{dungeonId:row.id});
    assert(e.baseStats);
    enemies[id]??={id,name:e.name,role,before:e.baseStats,sites:[]};
    if(!enemies[id].sites.includes(row.id))enemies[id].sites.push(row.id);
  }
}
assert(Object.keys(enemies).length);
const coverage=d.worldRoutes.nodes.filter(node=>node.rank===1).map(node=>{
  const pool=formations(d,node,n,salt).strong;
  return {site:node.id,anyStrong:pool.length,namedStrong:pool.filter(x=>x.foes.some(e=>enemies[e.monsterId]?.role==='strong')).length};
});
const execute=async(scale)=>{
  const rows=Object.fromEntries(Object.entries(enemies).map(([id,{before}])=>[id,{...before,str:Math.round(before.str*scale),mag:Math.round(before.mag*scale),spd:Math.round(before.spd*spdFactor)}]));
  const results=await run({stars:[1],n,routes:routeOnly?12:0,salt,stages:confirm||routeOnly?[0,1,2,3,4]:[0,2,4],supplies:'starter-budget',roles:routeOnly?[]:roles,overrides:{1:rows}});
  const report={n,salt,scale,spdFactor,enemies,rows,coverage,summary:results.summary,sites:results.sites};
  writeFileSync(out+'/focus-star1-'+(variant==='attack'?'':variant+'-')+scale+'-'+salt+'.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({scale,n,salt,results:results.summary.map(x=>[x.role,x.stage,x.wins,x.n,x.questions,x.ko,x.medicine])}));
};
for(const scale of variant==='attack'?[1,1.35,1.7,2.1]:variant==='confirm'||variant==='route-review'?[1,1.7]:[1.7])await execute(scale);
