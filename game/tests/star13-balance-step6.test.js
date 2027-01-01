import assert from 'node:assert/strict';
import test from 'node:test';
import {ROUTE_PLANS,ARENA_PLANS,previewRoute,tuneEnemy} from '../verification/star13-readiness/step6-tuning.mjs';
import {ROUTE_PLANS as STEP5,ARENA_PLANS as STEP5_ARENAS} from '../verification/star13-readiness/step5-tuning.mjs';
function enemy(id){return {monsterId:id,hp:100,maxHp:100,str:100,mag:50,actionCount:2,baseStats:{hp:100,str:100,mag:50}};}

test('STEP6 does not change prior candidate definitions and only scales fresh battle instances',()=>{
 for(const [site,plans] of Object.entries(STEP5))for(const [plan,r] of Object.entries(plans))assert.deepEqual(ROUTE_PLANS[site][plan],r);
 for(const [plan,r] of Object.entries(STEP5_ARENAS))assert.deepEqual(ARENA_PLANS[plan],r);
 const w=enemy('skeleton'),other=enemy('map2_catacombs_verm');
 const b={round:0,enemies:[w,other]};
 const r=previewRoute('E',b,{id:'map2_old_catacombs'});
 assert.equal(r.length,2);assert.equal(w.hp,90);assert.equal(other.actionCount,1);
 assert.equal(w.actionCount,2);
 const solo={round:0,enemies:[enemy('skeleton')]};
 assert.deepEqual(previewRoute('E',solo,{id:'map2_old_catacombs'}),[]);
 const outside={round:0,enemies:[enemy('skeleton')]};
 assert.deepEqual(previewRoute('C',outside,{id:'map2_stoneguard_pass'}),[]);
 assert.throws(()=>previewRoute('E',{round:1,enemies:[enemy('skeleton')]},{id:'map2_old_catacombs'}));
});
test('arena HP/power split keeps original actions and updates base stats',()=>{
 const e=enemy('arena');const r=tuneEnemy(e,ARENA_PLANS.Q);
 assert.equal(e.maxHp,70);assert.equal(e.str,60);assert.equal(e.mag,30);
 assert.equal(e.actionCount,2);assert.equal(e.baseStats.hp,70);assert.equal(r.before.hp,100);
});
