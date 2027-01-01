import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {makeEnemy,createBattle} from '../js/battle.js';
import {makeEncounter} from '../js/encounter.js';
import {catalogEnemyProfiles} from '../js/monster-catalog-details.js';
import {createNewGame, defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {ROUTE_PLANS,ARENA_PLANS} from '../verification/star13-readiness/step6-tuning.mjs';

const d=await loadPublicGameData(),pin={};
pinEnemyStatPreview(d,pin);
const live=encounterStatsForRun(d,pin),old=encounterStatsForRun(d,{...pin,star13RouteBalanceRevision:undefined});
const choices={map2_old_catacombs:'E',map2_stoneguard_pass:'C',map2_forest_king_gate:'M',map2_windward_trail:'M',map3_coral_shoals:'E'};
const compare=(a,b,p)=>{
 assert.equal(a.maxHp,Math.round(b.maxHp*p[0]));
 assert.equal(a.hp,a.maxHp);
 assert.equal(a.str,Math.round(b.str*p[1]));
 assert.equal(a.mag,Math.round(b.mag*p[1]));
 assert.equal(a.actionCount,p[2]??b.actionCount);
 if(a.baseStats)assert.deepEqual(a.baseStats,{...b.baseStats,hp:a.maxHp,str:a.str,mag:a.mag});
 for(const k of ['lv','maxMp','def','res','spd','weak','resist','immune','statusAffinity','skillProfile','rewardProfile','gearGapStar'])assert.deepEqual(a[k],b[k],a.monsterId+'/'+k);
};

test('new public expedition pins the scoped STEP6/STEP5 adjustments at exactly the selected strength; other sites remain unchanged',()=>{
 assert.equal(pin.star13RouteBalanceRevision,1);
 for(const [site,plan] of Object.entries(choices)) for(const [id,p] of Object.entries(ROUTE_PLANS[site][plan])){
  const node=d.worldRoutes.nodes.find(n=>n.id===site);
  assert(node.habitat.some(h=>h.id===id),site+'/'+id);
  const opts={dungeonId:site,formationSize:2};
  compare(makeEnemy(live,id,opts),makeEnemy(old,id,opts),p);
  if(p[3])assert.deepEqual(makeEnemy(live,id,{dungeonId:site}),makeEnemy(old,id,{dungeonId:site}));
  else {
   const profile=catalogEnemyProfiles(d,d.monsters.get(id),{id:site,star:node.rank,floors:[]})[0].enemy;
   const fresh=makeEnemy(live,id,{dungeonId:site});
   assert.equal(profile.maxHp,fresh.maxHp);assert.equal(profile.actionCount,fresh.actionCount);
  }
 }
 for(const site of ['map1_old_road','map9_drift_beach','map3_wave_shore','map3_pearl_cove']){
  const node=d.worldRoutes.nodes.find(n=>n.id===site);
  for(const {id} of node.habitat)assert.deepEqual(makeEnemy(live,id,{dungeonId:site,formationSize:3}),makeEnemy(old,id,{dungeonId:site,formationSize:3}));
 }
 assert.deepEqual(makeEnemy(live,'map3_strong_020',{dungeonId:'map3_coral_shoals'}),makeEnemy(old,'map3_strong_020',{dungeonId:'map3_coral_shoals'}));
});
test('actual old-catacomb authored formations only reduce specified mixed normal enemies; preserves draw identities',()=>{
 const site='map2_old_catacombs',rows=d.dungeonFloors.filter(r=>r.dungeonId===site&&r.worldEncounter?.formation);
 let mixed=0;
 for(const row of rows)for(const pattern of row.worldEncounter.formation.patterns){
  const rowOverride={...row,worldEncounter:{...row.worldEncounter,formation:{...row.worldEncounter.formation,counts:{[pattern.count]:1},patterns:[pattern]}}};
  const a=makeEncounter(live,site,row.floor,()=>0,{rowOverride}),b=makeEncounter(old,site,row.floor,()=>0,{rowOverride});
  assert.deepEqual(a.map(e=>e.monsterId),b.map(e=>e.monsterId));
  for(const [i,e] of a.entries()){
   const p=ROUTE_PLANS[site].E[e.monsterId];
   if(p&&(!p[3]||a.length>1)){compare(e,b[i],p);if(p[3])mixed++;}
   else assert.deepEqual(e,b[i]);
  }
 }
 assert(mixed>0);
 // The solo guarantee is also asserted explicitly above.
});
test('new run stores the route pin and materialized combat reloads without reapplying it; old runs omit the pin',()=>{
 const storage=new MemoryStorage(),session=new GameSession({storage});
 assert(session.startNew(createNewGame(d,defaultPartySpecs(d))));
 startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:37});
 assert.equal(session.run.star13RouteBalanceRevision,1);
 const b=startNextBattle(d,session);
 const resumed=new GameSession({storage});
 assert.equal(resumed.run.star13RouteBalanceRevision,1);
 assert.deepEqual(resumed.run.battle.enemies,b.enemies);
 assert.equal(old.star13RouteBalanceRevision,undefined);
});
test('approved arena rows include the STEP8 AE adjustment for Ornea',()=>{
 const rows=[['job_trial_v2_1','J',4785,240,109],['job_trial_v2_2','K',12320,779,489],['job_trial_v2_3','L',26235,1430,2420],['champion_trial_v1_1','H',13506,468,311],['champion_trial_v1_2','U',27448,1080,756]];
 for(const [id,plan,hp,str,mag] of rows){
  const m=d.monsters.get(id),e=makeEnemy(d,id,{boss:true,lv:m.fixedStats.level}),p=ARENA_PLANS[plan];
  assert.deepEqual([e.maxHp,e.str,e.mag],[Math.round(hp*p[0]),Math.round(str*p[1]),Math.round(mag*p[1])]);
  assert.equal(e.actionCount,d.balance.enemy_action_counts[id]??m.actionCount??1);
 }
 const e=makeEnemy(d,'champion_trial_v1_3',{boss:true,lv:30});
 assert.deepEqual([e.hp,e.maxHp,e.str,e.mag,e.actionCount],[27713,27713,848,1147,2]);
 assert.deepEqual([e.baseStats.hp,e.baseStats.str,e.baseStats.mag],[27713,848,1147]);
});
