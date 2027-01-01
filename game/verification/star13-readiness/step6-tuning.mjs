// STEP6: bounded follow-up previews, not production balance modifications.
import assert from 'node:assert/strict';
import {STAGES,ROUTE_PLANS as PRIOR_ROUTES,ARENA_PLANS as PRIOR_ARENAS,tuningFixture,tuneEnemy} from './step5-tuning.mjs';
export {STAGES,tuningFixture,tuneEnemy};
export const ROUTE_PLANS={
 ...PRIOR_ROUTES,
 map2_old_catacombs:{...PRIOR_ROUTES.map2_old_catacombs,
  E:{map2_catacombs_verm:[.67,.68,1],map2_catacombs_nox:[.72,.72],map2_strong_005:[.85,.85],
     skeleton:[.90,.90,null,'mixed'],poison_spider:[.90,.90,null,'mixed'],eq3_road_wisp:[.90,.90,null,'mixed']},
  F:{map2_catacombs_verm:[.60,.62,1],map2_catacombs_nox:[.65,.65],map2_strong_005:[.82,.82],
     skeleton:[.85,.85,null,'mixed'],poison_spider:[.85,.85,null,'mixed'],eq3_road_wisp:[.85,.85,null,'mixed']}},
 map3_coral_shoals:{...PRIOR_ROUTES.map3_coral_shoals,
  E:{map3_coral_shelka:[.73,.66,2]},
  F:{map3_coral_shelka:[.78,.72,2],map3_strong_020:[.90,.85]}},
 map2_forest_king_gate:{...PRIOR_ROUTES.map2_forest_king_gate,
  M:{map2_gate_bulk:[.69,.66,1],map2_gate_sylvan:[.75,.72,2],map2_strong_012:[.84,.78]}},
 map2_windward_trail:{...PRIOR_ROUTES.map2_windward_trail,
  M:{map2_strong_011:[.84,.85],map2_trail_valstorm:[.85,.87,2]}}
};
export const ARENA_PLANS={...PRIOR_ARENAS,K:[.62,.66], N:[.52,.57], P:[.58,.74], Q:[.70,.60], I:[.55,.59], R:[.56,.55], U:[.57,.53], V:[.76,.64]};
export function previewRoute(plan,b,node){
 assert.equal(b.round,0);assert(ROUTE_PLANS[node.id]);
 const rules=plan==='base'?{}:ROUTE_PLANS[node.id][plan];assert(rules);
 return b.enemies.flatMap(e=>{
  const p=rules[e.monsterId];
  return p&&(!p[3]||b.enemies.length>1)?[tuneEnemy(e,p)]:[];
 });
}
