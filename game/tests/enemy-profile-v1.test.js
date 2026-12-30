import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEnemy,nextTurn,enemyStatusTier} from '../js/battle.js';
import {catalogEnemyProfiles} from '../js/monster-catalog-details.js';
import {startRun,startNextBattle,afterBattle} from '../js/dungeon.js';
import {worldDataForRun} from '../js/world-journey.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {applyFormationChanges} from '../js/enemy-profile-v1.js';
import {statPatches,formationPatches} from '../js/enemy-profile-v1-data.js';

const data=await loadPublicGameData();
function begin(site='map1_grassland',floor=1,old=false) {
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  assert.equal(session.run.enemyProfileRevision,1);
  session.updateRun(run=>{
    if(old) {delete run.enemyProfileRevision;delete run.enemyBehaviorRevision;delete run.enemyBossRevision;}
    run.dungeonId=site;
    run.floor=floor;
    run.route=structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===site));
    if(!old) run.route.forEach(applyFormationChanges);
    delete run.bounty;
    run.state='ready';
  });
  return new GameSession({storage});
}

test('出発時の版を保持し、同じ敵でも配置★ごとの能力を戦闘と図鑑に反映する',()=>{
  const current=worldDataForRun(data,begin().run);
  const past=worldDataForRun(data,begin(undefined,1,true).run);
  let changed=0;
  for(const [k,stats] of Object.entries(statPatches)) {
    const [id,rank]=k.split('@');
    const node=data.worldRoutes.nodes.find(n=>n.rank===+rank&&n.habitat?.some(h=>h.id===id));
    assert.ok(node,k);
    const old=makeEnemy(past,id,{dungeonId:node.id});
    const enemy=makeEnemy(current,id,{dungeonId:node.id});
    for(const s of ['hp','str','mag','def','res','spd','mp','actionCount','evasion','physicalHit']) {
      assert.equal(enemy[s],stats[s]??old[s],k+' '+s);
    }
    assert.equal(enemy.maxHp,enemy.hp);
    assert.equal(enemy.baseStats.hp,enemy.hp);
    if(enemy.monsterId!=='map4_future_berio') changed++;
  }
  assert.equal(changed,457);
  const id='map4_future_berio',dungeonId='map5_sector_zero';
  assert.equal(makeEnemy(past,id,{dungeonId}).mag,12412);
  assert.equal(makeEnemy(current,id,{dungeonId}).mag,11171);
  assert.equal(catalogEnemyProfiles(data,data.monsters.get(id),{id:dungeonId,star:7,floors:[1]})[0].enemy.mag,11171);
  assert.deepEqual(makeEnemy(current,id),makeEnemy(past,id));
  assert.equal(makeEnemy(current,'slime',{dungeonId:'map1_grassland'}).evasion,0);
});

test('個別の開幕相性とボスの異常耐性を適用し、共通の敵マスターを変更しない',()=>{
  const live=worldDataForRun(data,begin().run);
  const at=(id,rank)=>{
    const node=data.worldRoutes.nodes.find(n=>n.rank===rank&&n.habitat?.some(h=>h.id===id));
    return makeEnemy(live,id,{dungeonId:node.id,boss:true});
  };
  const m=data.monsters.get('map14_lufelis');
  const before=structuredClone(m.weak);
  const enemy=at(m.id,7);
  assert.deepEqual(enemy.weak,['pierce','dark']);
  assert.deepEqual(enemy.immune,['light']);
  assert.deepEqual(m.weak,before);
  const boss=at('map2_trail_valstorm',3);
  assert.equal(enemyStatusTier(data,boss,'stun'),'〇');
  assert.equal(enemyStatusTier(data,boss,'petrify'),'×');
  assert.equal(enemyStatusTier(data,boss,'taunt'),'〇');
});

for(const [site,id,targets] of [
  ['map2_forest_king_gate','map2_gate_bulk',1],
  ['map4_firmament_altar','map4_canopy_orion',2],
  ['map5_ancient_city_heart','map5_core_vertig',2],
]) test(id+' は地点補正後に最大2人。再戦・図鑑にも適用し、旧遠征はそのまま',()=>{
  const session=begin(site,3), prior=begin(site,3,true),profileOnly=begin(site,3);
  // First enemy revision (before the placement-specific behavior rollout).
  profileOnly.updateRun(run=>{delete run.enemyBossRevision;});
  const battle=startNextBattle(data,session);
  const skills=b=>b.enemies.find(e=>e.monsterId===id).skillProfile.skills.filter(s=>s.kind==='attack');
  const current=skills(battle),old=skills(startNextBattle(data,prior));
  const firstRevision=skills(startNextBattle(data,profileOnly));
  assert.deepEqual(firstRevision.map(s=>s.targets),[targets,2]);
  assert.deepEqual(firstRevision,old.map(s=>({...s,targets:Math.min(s.targets,2)})));
  assert.equal(current.find(s=>s.basic).targets,targets);
  assert.ok(current.every(s=>Number.isInteger(s.targets)&&s.targets<=2));
  assert.equal(old[1].targets,3);
  const book=catalogEnemyProfiles(data,data.monsters.get(id),{id:site,star:data.dungeons.get(site).rank,floors:[3]});
  assert.deepEqual(book[0].skills.filter(s=>s.kind==='attack').map(s=>s.targets),current.map(s=>s.targets));
  session.run.battle.result='fled';
  afterBattle(data,session);
  assert.deepEqual(skills(startNextBattle(data,session)),current);
});

test('2回行動は維持。複数対象の通常攻撃は同じRの2回目だけ単体になる',()=>{
  const id='map4_canopy_orion', session=begin('map4_firmament_altar',3);
  const b=startNextBattle(data,session), index=b.enemies.findIndex(e=>e.monsterId===id);
  const enemy=b.enemies[index];
  enemy.mp=0;
  enemy.str=1;
  assert.equal(enemy.actionCount,2);
  for(const round of [1,2]) {
    b.round=round;
    b.turn=null;
    b.queue=[{side:'enemy',i:index},{side:'enemy',i:index},{side:'ally',i:0}];
    session.game.catalog.observedActions={};
    nextTurn(data,session.game,b);
    assert.deepEqual(session.game.catalog.observedActions[id].map(a=>a.targets),[2,1]);
    assert.equal(enemy.skillProfile.skills[0].targets,2);
  }
});

test('通常戦は67区間の重みだけを再編し、人数抽選・固定戦・元データは維持する',()=>{
  assert.equal(Object.values(formationPatches).flat().length,67);
  const original=structuredClone(data.dungeonFloors);
  for(const source of data.dungeonFloors) {
    const row={...source};
    applyFormationChanges(row);
    if(source.worldFixedEncounter) { assert.deepEqual(row,source); continue; }
    const f=row.worldEncounter?.formation;
    if(!f) continue;
    assert.deepEqual(f.counts,source.worldEncounter.formation.counts);
    assert.equal(new Set(f.patterns.map(p=>p.id)).size,f.patterns.length);
    for(const p of f.patterns) {
      assert.equal(p.enemies.length,p.count);
      assert.ok(p.weight>0&&f.counts[p.count]>0);
      for(const id of p.enemies) assert.ok(data.monsters.has(id),id);
    }
    for(const [count,weight] of Object.entries(f.counts)) {
      if(weight>0) assert.ok(f.patterns.some(p=>p.count===+count));
    }
  }
  assert.deepEqual(data.dungeonFloors,original);
  const well=begin('map1_well');
  assert.ok(well.run.route[0].worldEncounter.formation.patterns.some(p=>p.id==='02a-S1'));
});
