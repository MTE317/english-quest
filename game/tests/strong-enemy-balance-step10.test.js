import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData,loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {installStrongEnemyExpansion} from '../js/strong-enemy-expansion.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {applyFormationChanges} from '../js/enemy-profile-v1.js';
import {makeEnemy} from '../js/battle.js';
import {catalogEnemyProfiles} from '../js/monster-catalog-details.js';
import {currentMonsterRole} from '../js/enemy-placement-role.js';
import {strongExpansionRoundStart,strongExpansionOnHit,strongExpansionEndRound,strongExpansionOptions} from '../js/strong-enemy-expansion-combat.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';

const data=await loadPublicGameData(), pin={};
pinEnemyStatPreview(data,pin);
const live=encounterStatsForRun(data,pin);
const old=encounterStatsForRun(data,{...pin,enemyStatRevisions:{...pin.enemyStatRevisions,1:7,8:2,10:2,12:2}});
const changes=new Map([
 ['map1_hill_crown_florula',{star:1,hp:3073,oldHp:3615,actions:2,oldActions:3}],
 ['map1_field_great_mantis',{star:1,hp:2542,oldHp:2991,actions:2,oldActions:3}],
 ['map13_strong_087',{star:8,hp:11760,oldHp:9800}],
 ['map11_strong_079',{star:10,hp:24765,oldHp:19050}],
 ['map17_strong_109',{star:12,hp:19063,oldHp:15250}],
]);
const siteFor=id=>data.worldRoutes.nodes.find(n=>n.habitat.some(h=>h.id===id));
const enemy=(id,source=live)=>makeEnemy(source,id,{dungeonId:siteFor(id).id});

test('STEP10 only changes five placement HPs and two action counts; old pins and catalog agree',()=>{
 assert.deepEqual(pin.enemyStatRevisions,{1:8,2:7,3:9,4:5,5:6,6:7,7:7,8:3,9:2,10:3,11:2,12:3});
 for(const [star,rows] of live.encounterStatsByStar){
  const before=old.encounterStatsByStar.get(star);
  assert.equal(rows.size,before.size);
  for(const [id,stats] of rows){
   const change=changes.get(id);
   assert.deepEqual(stats,change?.star===star?{...before.get(id),hp:change.hp}:before.get(id),id);
  }
  const a=live.encounterCombatByStar.get(star).actions,b=old.encounterCombatByStar.get(star).actions;
  assert.equal(a.size,b.size);
  for(const [id,count] of a)assert.equal(count,changes.get(id)?.star===star?(changes.get(id).actions??b.get(id)):b.get(id),id);
 }
 for(const [id,c] of changes){
  const a=enemy(id),b=enemy(id,old),site=siteFor(id);
  assert.equal(a.hp,c.hp);assert.equal(b.hp,c.oldHp);
  if(c.actions){assert.equal(a.actionCount,c.actions);assert.equal(b.actionCount,c.oldActions);}
  const profile=catalogEnemyProfiles(data,data.monsters.get(id),{id:site.id,star:site.rank,floors:[1]})[0].enemy;
  // STEP10's pinned placement stays at 3073; the current ★1 STEP5
  // expedition/catalog adds the separately reviewed Florula HP adjustment.
  assert.equal(profile.hp,id==='map1_hill_crown_florula'?3319:a.hp);
  assert.equal(profile.actionCount,a.actionCount);
  if(a.skillProfile?.strongExpansion)assert.deepEqual(profile.skillProfile,a.skillProfile);
  for(const key of ['str','mag','def','res','spd','maxMp','weak','resist','immune','statusAffinity','rewardProfile'])
   assert.deepEqual(a[key],b[key],id+'/'+key);
 }
});

test('special profiles use pinned revisions, earlier telegraph/phase and limited post-shield skill',()=>{
 const tempo=enemy('map13_strong_087'),mut=enemy('map11_strong_079'),snow=enemy('map17_strong_109');
 assert.equal(tempo.skillProfile.special.prepareFromRound,1);
 assert.equal(enemy(tempo.monsterId,old).skillProfile.special.prepareFromRound,2);
 assert.equal(mut.skillProfile.special.hpThreshold,.8);
 assert.equal(enemy(mut.monsterId,old).skillProfile.special.hpThreshold,.5);
 const b={round:1,enemies:[mut]};strongExpansionRoundStart(b,()=>{});
 mut.hp=Math.floor(mut.maxHp*.79);b.round=2;strongExpansionRoundStart(b,()=>{});
 assert.equal(mut.strongExpansionState.phase,'open');
 assert.equal(snow.skillProfile.special.afterSkillMaxUses,1);
 assert.equal(snow.skillProfile.skills.find(s=>s.name==='雪蓮弾').maxUses,1);
 assert.notEqual(enemy(snow.monsterId,old).skillProfile.special.afterSkillMaxUses,1);
 const battle={round:1,enemies:[snow],allies:[{statuses:{}}]},game={party:[{hp:100}]};
 const special=snow.skillProfile.special;
 strongExpansionOnHit(snow,1,{elements:[special.counterElement],magic:special.damageMode==='magic',damage:1},()=>{});
 strongExpansionEndRound(battle,()=>{});battle.round=2;
 const choices=strongExpansionOptions(data,battle,0,redesignChoices(data,game,battle,0,[0],()=>100));
 assert.equal(choices[0].skill.name,'雪蓮弾');
});

const targetSites=new Map([
 ['map3_wave_shore',{id:'map3_strong_019',from:'map3_shore_kail',to:'map3_coral_momu'}],
 ['map3_pearl_cove',{id:'map3_pearl_klav',from:'map3_shore_kail',to:'map3_pearl_niad'}],
 ['map3_coral_shoals',{id:'map3_strong_020'}],
 ['map9_drift_beach',{id:'map9_strong_062'}],
 ['map4_primeval_dragon_den',{id:'map4_den_ohrun'}],
 ['map5_alloy_vault',{id:'map5_alloy_bruk'}],
]);
const probabilities=f=>new Map(f.patterns.map(p=>[p.id,{
 p,prob:f.counts[p.count]/Object.values(f.counts).reduce((a,b)=>a+b,0)*p.weight/f.patterns.filter(q=>q.count===p.count).reduce((a,q)=>a+q.weight,0)
}]));
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-10,label+': '+a+' vs '+b);

test('all fixed battles and non-target pattern odds preserved; solo transfer keeps individual strong odds',async()=>{
 const baseline=await loadLiveData({legacyStrongEnemyFixtures:true});
 installStrongEnemyExpansion(baseline);
 assert.equal(baseline.dungeonFloors.length,data.dungeonFloors.length);
 let changed=0;
 for(const oldRow of baseline.dungeonFloors){
  const before=structuredClone(oldRow), after=structuredClone(data.dungeonFloors.find(r=>r.dungeonId===before.dungeonId&&r.floor===before.floor));
  assert.deepEqual(before.worldFixedEncounter,after.worldFixedEncounter);
  applyFormationChanges(before);applyFormationChanges(after);
  const change=targetSites.get(before.dungeonId);
  if(!before.worldEncounter||!change){assert.deepEqual(after.worldEncounter,before.worldEncounter);continue;}
  const a=probabilities(after.worldEncounter.formation),b=probabilities(before.worldEncounter.formation);
  const solo=[...b.values()].find(({p})=>p.count===1&&p.enemies.includes(change.id));
  let transfer=0;
  for(const [id,{p,prob}] of b){
   if(!change.from&&p.count>1&&p.enemies.includes(change.id)){
    assert.ok(!a.has(id));transfer+=prob;changed++;continue;
   }
   const q=a.get(id);assert.ok(q,id);
   if(p!==solo?.p||change.from)near(q.prob,prob,id);
   const expected=change.from&&p.enemies.includes(change.id)?p.enemies.map(i=>i===change.from?change.to:i):p.enemies;
   assert.deepEqual(q.p.enemies,expected,id);
   if(JSON.stringify(expected)!==JSON.stringify(p.enemies))changed++;
  }
  if(!change.from&&solo)near(a.get(solo.p.id).prob,solo.prob+transfer,solo.p.id);
  const rate=rows=>[...rows.values()].filter(({p})=>p.enemies.includes(change.id)).reduce((s,r)=>s+r.prob,0);
  near(rate(a),rate(b),before.dungeonId+':'+before.floor);
  assert.ok([...a.values()].every(({p,prob})=>p.enemies.length===p.count&&prob>0));
 }
 assert.ok(changed>0);
 const all=new Set();
 for(const n of data.worldRoutes.nodes){
  const ids=n.habitat.filter(h=>currentMonsterRole(data,h.id)==='strong').map(h=>h.id);
  assert.ok(ids.length,n.id);
  for(const id of ids){assert.ok(!all.has(id),id);all.add(id);}
 }
 assert.equal(all.size,127);
});
