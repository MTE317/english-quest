import {reassessEnemyProfile} from '../js/status-balance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {createBattle,makeEnemy,nextTurn} from '../js/battle.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV2} from '../js/enemy-tactics-map1-woods-road-hill.js';

// 各弾の編成網羅テストは、その弾を公開した時点の世界で検証する。
const data=(await loadLiveData({legacyBattleFixtures:true})).previousEnemyRedesignWorld.previousEnemyRedesignWorld;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const fixture=(node,seed=127)=>{
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(fresh());
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
  session.updateRun(r=>{
    assert.equal(r.enemyTacticsRevision,currentEnemyTacticsRevision);
    Object.assign(r,{dungeonId:node,floor:1,battleIndex:0,route:structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===node)),state:'ready'});
    delete r.bounty;
  });
  return {session,storage};
};

test('3地点22種の行動のみ更新し、新世代・既存世代の取得値/敵性能、非対象地点を区別',()=>{
  const unique=new Set();
  for(const [site,ids] of Object.entries(enemyTacticsSitesV2)){
    const node=data.worldRoutes.nodes.find(n=>n.id===site);
    assert.deepEqual(new Set(ids),new Set([...node.sections.flatMap(s=>s.pool),...node.bounties.map(b=>b.id),...Object.values(node.fixedBattles).flatMap(f=>f.enemies)]));
    for(const id of ids){
      unique.add(id);
      const e=makeEnemy(data,id),old=structuredClone(e);
      applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:1},[e]);
      assert.deepEqual(e,old);
      applyEnemyTacticsForRun({dungeonId:'map1_valley',enemyTacticsRevision:2},[e]);
      assert.deepEqual(e,old);
      applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:2},[e]);
      const {skillProfile,...rest}=e,{skillProfile:prev,...before}=old;
      assert.deepEqual(rest,before);
      assert.equal(skillProfile.skills.reduce((sum,s)=>sum+s.weight,0),100);
      for(const s of skillProfile.skills){
        if(s.kind==='heal')assert.ok(s.rate>0,'missing heal rate: '+id);
        if(s.kind==='buff')assert.ok(s.rate>0&&s.stat&&s.turns>0,'missing buff values: '+id);
        if(s.element)assert.ok(data.elements.has(s.element));
        for(const a of s.ailments??[])assert.ok(data.statusEffects.has(a.id));
      }
    }
  }
  assert.equal(unique.size,22);
  for(const site of ['map1_grassland','map1_well']){
    const a=makeEnemy(data,'slime'),b=structuredClone(a);
    applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:1},[a]);
    applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:2},[b]);
    assert.deepEqual(a,b);
  }
});

test('世代2だけが第2弾の編成で新行動を使い、敵Lv・順序を固定し再読込でも維持する',()=>{
  for(const site of Object.keys(enemyTacticsSitesV2))for(const season of ['spring','summer','autumn','winter']){
    const {session,storage}=fixture(site),old=fixture(site).session;
    session.updateRun(r=>{r.worldSeason=season;});
    old.updateRun(r=>{r.worldSeason=season;r.enemyTacticsRevision=1;});
    const prev=startNextBattle(data,old),now=startNextBattle(data,session);
    assert.deepEqual(now.enemies.map(e=>[e.monsterId,e.lv,e.hp,e.mp]),prev.enemies.map(e=>[e.monsterId,e.lv,e.hp,e.mp]));
    for(const unit of now.enemies){
      const reference=makeEnemy(data,unit.monsterId);
      applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:2},[reference]);
      reassessEnemyProfile(reference,data.monsters.get(unit.monsterId).rank);
      assert.deepEqual(unit.skillProfile,reference.skillProfile);
    }
    assert.deepEqual(new GameSession({storage}).run.battle.enemies,now.enemies);
  }
});

test('オベロンの回復は仲間の55%以下のみ・呪い不可・2回まで（実戦）',()=>{
  const site='map1_hill', {session,storage}=fixture(site);
  session.updateRun(r=>{
    const def=data.worldRoutes.nodes.find(n=>n.id===site).bounties[0];
    r.floor=def.floors[0];r.bounty={...def,floor:r.floor,battle:0,optional:true};
  });
  startNextBattle(data,session);
  const resumed=new GameSession({storage}), offer=resumed.run.bountyEncounter;
  chooseWorldBounty(data,resumed,'challenge',offer.instanceId);
  const foe=resumed.run.battle.enemies.find(e=>e.monsterId==='map1_bounty_oberon');
  const heal=foe.skillProfile.skills.find(s=>s.kind==='heal');
  assert.equal(heal.rate,.24);
  const unit=makeEnemy(data,'nut_squirrel');
  unit.hp=Math.floor(unit.maxHp*.49);unit.statuses.curse={turns:99};
  const game=fresh(), b=createBattle(data,game,{enemies:[foe,unit],seed:53});
  foe.skillProfile.skills=[heal];foe.mp=20;
  const fields=p=>{b.round=p;b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];const seen=[];nextTurn(data,game,b,{onEnemyAction:(_,name)=>seen.push(name)});return seen;};
  assert.deepEqual(fields(1),['待機']);
  delete unit.statuses.curse;
  assert.deepEqual(fields(2),['花の祝福']);
  assert.ok(unit.hp>unit.maxHp*.55);
  unit.hp=6;
  assert.deepEqual(fields(3),['待機']);
  assert.deepEqual(fields(5),['花の祝福']);
  unit.hp=6;
  assert.deepEqual(fields(8),['待機']);
  assert.equal(foe.mp,12);
});
