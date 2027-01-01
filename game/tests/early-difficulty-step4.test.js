import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {makeEncounter} from '../js/encounter.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {applyEnemyBehaviors} from '../js/enemy-redesign-runtime.js';
import {catalogEnemyProfiles,catalogAction} from '../js/monster-catalog-details.js';
import {worldDataForRun} from '../js/world-journey.js';
import {applyLevelRelativeStar1PlaytestBalance} from '../js/level-relative-playtest-balance.js';

const d=await loadPublicGameData();
const pin={}; pinEnemyStatPreview(d,pin);
const previous={...pin,star13RouteBalanceRevision:undefined,enemyStatRevisions:{...pin.enemyStatRevisions,1:6,2:6,3:8},enemyConceptRevision:1};
const changes={
 map1_old_road_knight:{hp:3750},
 map2_catacombs_verm:{hp:4300,str:900},
 map3_coral_shelka:{hp:12400},
 map3_pearl_klav:{hp:10400,str:1450},
};
const targets=[
 ['map1_old_road',3,'map1_old_road_knight',4690,324,3],
 ['map2_old_catacombs',3,'map2_catacombs_verm',6386,1038,2],
 ['map2_old_catacombs',6,'map2_catacombs_nox',7154,528,2],
 ['map2_stoneguard_pass',4,'map2_pass_grondel',7229,990,3],
 ['map3_coral_shoals',d.dungeonFloors.find(r=>r.dungeonId==='map3_coral_shoals'&&r.worldFixedEncounter?.enemies.includes('map3_coral_shelka')).floor,'map3_coral_shelka',15497,1703,3],
 ['map3_pearl_cove',1,'map3_pearl_klav',11553,1613,2],
];
function fieldRow(site,id) {
 const row=d.dungeonFloors.find(r=>r.dungeonId===site&&r.worldEncounter?.formation?.patterns.some(p=>p.enemies.includes(id)));
 assert.ok(row,id);
 const pattern=row.worldEncounter.formation.patterns.find(p=>p.enemies.includes(id));
 return {...row,worldEncounter:{...row.worldEncounter,formation:{counts:{[pattern.count]:1},patterns:[pattern]}}};
}
function projected(site,floor,id,old=false,publicRoute=false){
 const r=old?previous:publicRoute?pin:{...pin,star13RouteBalanceRevision:undefined},l=encounterStatsForRun(d,r),rank=l.dungeons.get(site).rank;
 const row=id==='map3_pearl_klav'?fieldRow(site,id):l.dungeonFloors.find(r=>r.dungeonId===site&&r.floor===floor);
 const ctx={...activeWorldEnemyCombatRules(l),...r,dungeonId:site,floor:row.floor};
 const enemies=makeEncounter(l,site,row.floor,()=>0,{rowOverride:row,boss:row.lastBattleIsBoss});
 applyEnemyTacticsForRun(ctx,enemies);applyEnemyBehaviors(ctx,enemies,rank);applyScopedBossBasicAttacks(ctx,enemies);
 if(publicRoute)applyLevelRelativeStar1PlaytestBalance(l,ctx,enemies,row.worldFixedEncounter?'fixed':'field');
 return enemies.find(e=>e.monsterId===id);
}

test('新規配置版は4個体の指定能力のみ変更し、旧配置・他★・行動数を保持する',()=>{
 const step4={...pin,enemyStatRevisions:{...pin.enemyStatRevisions,1:7,8:2,10:2,12:2}};
 const a=encounterStatsForRun(d,step4),b=encounterStatsForRun(d,{...previous,enemyStatRevisions:{...previous.enemyStatRevisions,8:2,10:2,12:2}});
 assert.deepEqual([1,2,3].map(n=>step4.enemyStatRevisions[n]),[7,7,9]);
 const edited=[];
 for(const [star,rows] of a.encounterStatsByStar){
  const old=b.encounterStatsByStar.get(star);
  const priorRows=[...rows].filter(([id])=>!d.monsters.get(id).skillProfile?.strongExpansion);
  assert.equal(priorRows.length,[...old.keys()].filter(id=>!d.monsters.get(id).skillProfile?.strongExpansion).length);
  assert.equal(a.encounterCombatByStar.get(star),b.encounterCombatByStar.get(star));
  for(const [id,values] of priorRows){
   assert.deepEqual(values,{...old.get(id),...changes[id]},star+':'+id);
   if(changes[id])edited.push(id);
  }
 }
 assert.deepEqual(edited.sort(),Object.keys(changes).sort());
});

test('実際の戦闘生成と図鑑で5体の調整を一致させ、ノクス・旧版の技・行動数を保持する',()=>{
 for(const [site,floor,id,hp,str,actions] of targets){
  const old=projected(site,floor,id,true),now=projected(site,floor,id);
  assert.ok(old&&now,id);
  assert.deepEqual([old.maxHp,old.str,old.actionCount],[hp,str,actions],id);
  assert.deepEqual([now.hp,now.maxHp,now.str,now.actionCount],[changes[id]?.hp??hp,changes[id]?.hp??hp,changes[id]?.str??str,actions],id);
  assert.deepEqual(now.baseStats,{...old.baseStats,...changes[id]},id);
  const expectedSkills=old.skillProfile.skills.map(s=>id==='map2_pass_grondel'?
   {...s,...(s.name==='岩拳'?{targets:2}:s.name==='薙ぎ払い斬撃'?{targets:4}:{})}:s);
  assert.deepEqual(now.skillProfile.skills,expectedSkills,id);
  for(const k of ['lv','mp','maxMp','mag','def','res','spd','weak','resist','immune','statusAffinity','redesignPassives'])
   assert.deepEqual(now[k],old[k],id+'/'+k);
  const catalog=catalogEnemyProfiles(d,d.monsters.get(id),{id:site,star:d.dungeons.get(site).rank,floors:[floor]}).find(p=>p.floors.includes(floor));
  assert.ok(catalog,id);
  const publicEnemy=projected(site,floor,id,false,true);
  assert.deepEqual([catalog.enemy.maxHp,catalog.enemy.str,catalog.enemy.mag,catalog.enemy.actionCount],[publicEnemy.maxHp,publicEnemy.str,publicEnemy.mag,publicEnemy.actionCount],id);
  assert.deepEqual(catalog.skills,publicEnemy.skillProfile.skills,id);
  if(id==='map2_pass_grondel'){
   assert.equal(catalogAction(d,catalog.skills.find(s=>s.name==='岩拳')).target,'最大2体');
   assert.equal(catalogAction(d,catalog.skills.find(s=>s.name==='薙ぎ払い斬撃')).target,'最大4体');
  }
 }
});

test('新旧の遠征・戦闘を保存再開してもグランドルの範囲が混在しない',()=>{
 for(const old of [false,true]){
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(createNewGame(d,defaultPartySpecs(d)));
  startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  session.updateRun(run=>{
   Object.assign(run,{dungeonId:'map2_stoneguard_pass',
    route:structuredClone(d.dungeonFloors.filter(r=>r.dungeonId==='map2_stoneguard_pass')),
    floor:4,battleIndex:0,state:'ready'});
   delete run.bounty;delete run.bountyEncounter;delete run.battle;
   if(old){delete run.star13RouteBalanceRevision;run.enemyStatRevisions=previous.enemyStatRevisions;run.enemyConceptRevision=1;}
  });
  const resumed=new GameSession({storage}),b=startNextBattle(d,resumed),enemy=b.enemies.find(e=>e.monsterId==='map2_pass_grondel');
  assert.ok(enemy);
  assert.deepEqual(enemy.skillProfile.skills.filter(s=>['岩拳','薙ぎ払い斬撃'].includes(s.name)).map(s=>s.targets),old?[3,'all']:[2,4]);
  assert.deepEqual(new GameSession({storage}).run.battle.enemies,b.enemies);
  assert.equal(worldDataForRun(d,resumed.run).encounterStatsByStar.get(2).get('map2_catacombs_verm').hp,old?6386:4300);
 }
});
