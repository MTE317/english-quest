import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn} from '../js/battle.js';
import {maxHp} from '../js/character.js';
import {MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {redesignChoices} from '../js/enemy-actions-v2.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV4} from '../js/enemy-tactics-map2.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const gate='map2_forest_king_gate';
function freshUnit(id,site){
  const e=makeEnemy(data,id);
  applyEnemyTacticsForRun({enemyTacticsRevision:4,dungeonId:site},[e]);
  return e;
}
function enemyThenAlly(g,b){
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const seen=[];nextTurn(data,g,b,{onEnemyAction:(_,name)=>seen.push(name)});return seen;
}

test('MAP2全9地点48種：行動以外は不変、旧遠征・他MAP対象外',()=>{
  const nodes=data.worldRoutes.nodes.filter(n=>n.id.startsWith('map2_'));
  assert.deepEqual(new Set(Object.keys(enemyTacticsSitesV4)),new Set(nodes.map(n=>n.id)));
  assert.equal(nodes.length,9);
  const seen=new Set();
  for(const n of nodes){
    const ids=enemyTacticsSitesV4[n.id];
    assert.deepEqual(new Set(ids.filter(id=>id!=='map4_melt_volk'||n.id!=='map5_alloy_vault')),new Set([...n.sections.flatMap(s=>s.pool).filter(id=>!data.monsters.get(id).skillProfile?.strongExpansion),...n.bounties.map(b=>b.id),...Object.values(n.fixedBattles).flatMap(f=>f.enemies)]));
    for(const mid of ids){
      seen.add(mid);
      const before=makeEnemy(data,mid), now=freshUnit(mid,n.id);
      const {skillProfile:p,...previous}=before,{skillProfile:q,...after}=now;
      assert.deepEqual(after,previous);
      assert.equal(q.skills.reduce((sum,x)=>sum+x.weight,0),100,mid);
      for(const sk of q.skills){
        if(sk.kind==='heal')assert.ok(sk.rate>0,mid);
        if(sk.kind==='buff')assert.ok(sk.rate>0&&sk.stat&&sk.turns,mid);
        if(sk.element)assert.ok(data.elements.has(sk.element),mid);
        for(const a of sk.ailments??[])assert.ok(data.statusEffects.has(a.id),mid);
      }
      for(const run of [{dungeonId:n.id,enemyTacticsRevision:3},{dungeonId:'map5_machina_gate',enemyTacticsRevision:4}]){
        applyEnemyTacticsForRun(run,[before]);assert.deepEqual(before.skillProfile,p);
      }
    }
  }
  assert.equal(seen.size,48);
});

test('沈黙時の物理代替はノクス・ヴァルストームのMP0通常のみに適用',()=>{
  for(const [id,site,alt] of [['map2_catacombs_nox','map2_old_catacombs','燭台打ち'],['map2_trail_valstorm','map2_windward_trail','翼打ち']]){
    const g=fresh(),e=freshUnit(id,site);
    e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.basic);
    e.hp=e.maxHp=1000;e.str=e.mag=4;e.statuses.silence={turns:3};
    const b=createBattle(data,g,{enemies:[e],seed:666});b.round=1;const mp=e.mp;
    const selected=redesignChoices(data,g,b,0,[0,1],maxHp)[0].skill;
    assert.deepEqual([selected.name,selected.magic,selected.element,selected.targets,selected.mp],[alt,false,'blunt',1,0]);
    assert.deepEqual(enemyThenAlly(g,b),[alt]);assert.equal(e.mp,mp);
  }
});

test('シルヴァンの自己回復はHP60%以下・呪い対象外・最大2回',()=>{
  const g=fresh(),e=freshUnit('map2_gate_sylvan',gate);
  e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.kind==='heal');
  e.hp=e.maxHp=1000;e.mp=24;
  const b=createBattle(data,g,{enemies:[e],seed:1});b.round=1;
  assert.deepEqual(enemyThenAlly(g,b),['待機']);
  e.hp=600;e.statuses.curse={turns:99};b.round=2;
  assert.deepEqual(enemyThenAlly(g,b),['待機']);
  delete e.statuses.curse;assert.deepEqual(enemyThenAlly(g,b),['生命の芽吹き']);assert.equal(e.hp,750);
  e.hp=600;b.round=3;assert.deepEqual(enemyThenAlly(g,b),['待機']);
  b.round=6;assert.deepEqual(enemyThenAlly(g,b),['生命の芽吹き']);
  e.hp=600;b.round=10;assert.deepEqual(enemyThenAlly(g,b),['待機']);assert.equal(e.mp,12);
});

test('森王の門のバルクは新しい行動を使い、既公開の通常攻撃単体化も維持する',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(fresh());startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:1});
  assert.equal(session.run.enemyTacticsRevision,currentEnemyTacticsRevision);
  const node=data.worldRoutes.nodes.find(n=>n.id===gate);
  const floor=Number(Object.entries(node.fixedBattles).find(([,f])=>f.boss==='map2_gate_bulk')[0]);
  session.updateRun(r=>{
    Object.assign(r,{dungeonId:gate,floor,battleIndex:0,state:'ready',route:structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===gate))});
    delete r.bounty;
  });
  startNextBattle(data,session);
  const b=new GameSession({storage}).run.battle, u=b.enemies.find(x=>x.monsterId==='map2_gate_bulk');
  assert.equal(u.skillProfile.skills.find(s=>s.basic).targets,1);
  assert.ok(u.skillProfile.skills.some(s=>s.id==='map2_gate_bulk_roots'));
});
