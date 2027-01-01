// STEP1 smoke only: 3 representative sites, 4 variants, 1 common seed/site.
// Not a win-rate measurement or a natural acquisition claim.
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {options,prepareFixture,expedition} from '../nightly-20261231/expeditions.mjs';
import {CARRY_PROFILES} from './carry-profiles.mjs';
const d=await loadPublicGameData();
for(const star of [1,2,3]){
 const node=d.worldRoutes.nodes.find(n=>!n.pending&&n.rank===star);
 assert(node);
 for(const name of Object.keys(CARRY_PROFILES)){
   const cfg=options(['--out','unused','--stars',String(star),'--carry-profile',name,'--stones','none','--seed','791231']);
   const fixture=prepareFixture(d,star,cfg),r=expedition(d,node,fixture,cfg,0);
   assert(!['timeout','unresolved'].includes(r.outcome),'smoke did not finish');
   console.log(JSON.stringify({profile:name,star,site:node.id,seed:r.seed,outcome:r.outcome,battles:r.routeBattles,
     questions:r.questions,carry:r.carry,cost:fixture.supplies.cost,blocked:r.battles.reduce((n,b)=>n+b.blocked,0)}));
 }
}
