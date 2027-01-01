// Verification ONLY. Enemy previews change fresh battle instances, not production masters.
import assert from 'node:assert/strict';
import {prepareFixture} from '../nightly-20261231/expeditions.mjs';
import {TARGETS,trainCounter,replaceGear,chooseStone,actionCounter} from './counter-build.mjs';
import {canEquip,maxHp,maxMp} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';

export const STAGES=['entry','standard','counter','rich'];
export const ROUTE_PLANS={
 map1_old_road:{A:{map1_old_road_knight:[.90,.90]},B:{map1_old_road_knight:[.82,.85]}},
 map2_old_catacombs:{A:{map2_catacombs_verm:[.85,.90],map2_catacombs_nox:[.90,.90],map2_strong_005:[.90,.90]},B:{map2_catacombs_verm:[.75,.80],map2_catacombs_nox:[.80,.82],map2_strong_005:[.85,.85]}},
 map2_stoneguard_pass:{A:{map2_pass_grondel:[.80,.82]},B:{map2_pass_grondel:[.75,.78,2],map2_strong_007:[.90,.90]},C:{map2_pass_grondel:[.65,.60,2],map2_strong_007:[.85,.85]}},
 map2_forest_king_gate:{A:{map2_gate_bulk:[.80,.82],map2_gate_sylvan:[.85,.85],map2_strong_012:[.90,.90]},B:{map2_gate_bulk:[.72,.78,1],map2_gate_sylvan:[.78,.80],map2_strong_012:[.85,.85]},C:{map2_gate_bulk:[.65,.55,1],map2_gate_sylvan:[.72,.65,2],map2_strong_012:[.82,.72]}},
 map2_windward_trail:{A:{map2_strong_011:[.88,.88],map2_trail_valstorm:[.90,.90]},B:{map2_strong_011:[.80,.82],map2_trail_valstorm:[.80,.84,2]}},
 map3_coral_shoals:{A:{map3_strong_020:[.90,.90,null,'mixed'],map3_coral_shelka:[.95,.95]},B:{map3_strong_020:[.82,.85],map3_coral_shelka:[.85,.90]},D:{map3_coral_shelka:[.78,.72,2]}},
 map9_drift_beach:{A:{map9_strong_062:[.90,.88,null,'mixed']},B:{map9_strong_062:[.80,.78,null,'mixed']}},
};
export const ARENA_PLANS={
 A:[.82,.85], J:[.78,.82], M:[.74,.78], S:[.69,.74], B:[.65,.70], L:[.58,.62], H:[.54,.58], C:[.50,.55], HP:[.72,1], ATK:[1,.72], UP:[1.18,1.12],
};
export function tuneEnemy(e,params){
 const [hp,atk,actions]=params;
 assert(e.hp===e.maxHp&&e.maxHp>0&&hp>0&&atk>0,'tune only fresh enemy');
 const before={hp:e.maxHp,str:e.str,mag:e.mag,actions:e.actionCount};
 e.hp=e.maxHp=Math.max(1,Math.round(e.maxHp*hp));
 e.str=Math.max(1,Math.round(e.str*atk));e.mag=Math.max(1,Math.round(e.mag*atk));
 if(e.baseStats)Object.assign(e.baseStats,{hp:e.maxHp,str:e.str,mag:e.mag});
 if(actions!=null){assert(Number.isInteger(actions)&&actions>=1&&actions<=4);e.actionCount=actions;}
 return {id:e.monsterId,before,after:{hp:e.maxHp,str:e.str,mag:e.mag,actions:e.actionCount},params};
}
export function previewRoute(plan,b,node){
 assert.equal(b.round,0);assert(ROUTE_PLANS[node.id]);
 const rules=plan==='base'?{}:ROUTE_PLANS[node.id][plan];assert(rules);
 const records=[];
 for(const e of b.enemies){const p=rules[e.monsterId];if(p&&(!p[3]||b.enemies.length>1))records.push(tuneEnemy(e,p));}
 return records;
}
export function tuningFixture(d,node,stage,gear,{arena=false,level=node.rank*10,targetId=TARGETS[node.id]}={}){
 assert(STAGES.includes(stage));const star=node.rank,target=d.monsters.get(targetId);assert(target);
 const counter=['counter','rich'].includes(stage),rich=stage==='rich',entry=stage==='entry';
 const mode={weak:counter,status:counter,upper:rich,lower:entry&&star>1,stones:counter,one:counter&&!rich&&star===1,future:false};
 const changes=[],stones=[];
 const cfg={fixedGear:gear[star],quality:entry?0:rich?2:1,levelOffset:level-star*10,apBudget:Math.round(25*level),
   stones:'none',carryProfile:'standard',carryMode:arena?'arena':'dungeon',memo:true,accuracy:.8,seed:791233,
   profile:'standard',bounty:'skip',recovery:'native',withdraw:false,maxQuestions:300};
 if(counter)cfg.trainMember=(d,m)=>trainCounter(d,m,target,mode);
 cfg.postBuild=(d,g)=>{for(const m of g.party){replaceGear(d,g,m,star,target,mode,changes);if(mode.stones)chooseStone(d,g,m,star,node,target,mode,stones);m.hp=maxHp(d,m);m.mp=maxMp(d,m);}};
 if(counter)cfg.actionPolicy=actionCounter(mode,targetId);
 const fixture=prepareFixture(d,star,cfg);
 for(const m of fixture.game.party){assert(equipmentWeight(d,m).ok);for(const [slot,item] of Object.entries(m.equip))assert(canEquip(d,m,slot,item).ok);}
 return {fixture,cfg,changes,stones};
}
