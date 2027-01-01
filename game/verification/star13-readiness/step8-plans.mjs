// All multipliers are absolute against pre-STEP7 stats, never cumulative.
import assert from 'node:assert/strict';
export const ORIGINAL={
 champion_arena_1:{hp:13506,str:468,mag:311,actions:2},
 champion_arena_2:{hp:27448,str:1080,mag:756,actions:2},
 champion_arena_3:{hp:32224,str:1346,mag:1820,actions:2},
};
export const PLANS={
 champion_arena_1:{base:[.54,.58],C:[.50,.55],MID:[.52,.565]},
 champion_arena_2:{base:[.57,.53],HP1:[.59,.51],HP2:[.62,.50],HP3:[.65,.47],HP4:[.60,.52]},
 champion_arena_3:{base:[1,1],V:[.76,.64],Z:[.84,.72],AB:[.80,.68],AC:[.87,.69],AD:[.80,.65],AE:[.86,.63],AF:[.90,.64]},
};
export function plannedStats(site,plan){
 const orig=ORIGINAL[site],p=PLANS[site]?.[plan];assert(orig&&p,site+'/'+plan);
 return {hp:Math.round(orig.hp*p[0]),str:Math.round(orig.str*p[1]),mag:Math.round(orig.mag*p[1]),actions:orig.actions};
}
export function previewChampion(e,site,plan){
 const before={hp:e.maxHp,str:e.str,mag:e.mag,actions:e.actionCount};
 assert.equal(e.hp,e.maxHp);assert.deepEqual(before,plannedStats(site,'base'),'production baseline mismatch '+site);
 const after=plannedStats(site,plan);
 if(plan!=='base'){
   e.hp=e.maxHp=after.hp;e.str=after.str;e.mag=after.mag;
   if(e.baseStats)Object.assign(e.baseStats,{hp:e.maxHp,str:e.str,mag:e.mag});
 }
 assert.equal(e.actionCount,after.actions);
 return {id:e.monsterId,before,after,params:PLANS[site][plan]};
}
