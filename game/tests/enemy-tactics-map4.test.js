import {reassessEnemyProfile} from '../js/status-balance.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending} from '../js/battle.js';
import {advanceRedesignPhase,redesignChoices} from '../js/enemy-actions-v2.js';
import {maxHp} from '../js/character.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV6} from '../js/enemy-tactics-map4.js';

const d=await loadLiveData(), firm='map4_firmament_altar', den='map4_primeval_dragon_den';
const fresh=()=>createNewGame(d,defaultPartySpecs(d));
function unit(id,site){
 const e=makeEnemy(d,id);
 applyEnemyTacticsForRun({dungeonId:site,enemyTacticsRevision:6},[e]);
 return e;
}

test('MAP4全9地点47種の行動を置換、世代・地点の範囲を保ち相性と能力は不変',()=>{
  const ns=d.worldRoutes.nodes.filter(n=>n.id.startsWith('map4_')), seen=new Set();
  assert.equal(ns.length,9);
  assert.deepEqual(new Set(Object.keys(enemyTacticsSitesV6)),new Set(ns.map(n=>n.id)));
  for(const n of ns){
    const ids=enemyTacticsSitesV6[n.id];
    assert.deepEqual(new Set(ids.filter(id=>id!=='map4_melt_volk'||n.id!=='map5_alloy_vault')),new Set([...n.sections.flatMap(s=>s.pool).filter(id=>!d.monsters.get(id).skillProfile?.strongExpansion),...n.bounties.map(x=>x.id),...Object.values(n.fixedBattles).flatMap(f=>f.enemies)]));
    for(const id of ids){
      seen.add(id);
      const old=makeEnemy(d,id), latest=unit(id,n.id);
      const {skillProfile:oldProfile,...a}=old,{skillProfile:newProfile,...b}=latest;
      assert.deepEqual(a,b);
      assert.equal(newProfile.skills.reduce((sum,s)=>sum+s.weight,0),100,id);
      for(const s of newProfile.skills){
        if(['heal','buff','barrier'].includes(s.kind))assert.ok(s.rate>0,id);
        if(s.element)assert.ok(d.elements.has(s.element),id);
        for(const q of s.ailments??[])assert.ok(d.statusEffects.has(q.id),id);
      }
      applyEnemyTacticsForRun({dungeonId:n.id,enemyTacticsRevision:5},[old]);
      applyEnemyTacticsForRun({dungeonId:'map5_machina_gate',enemyTacticsRevision:6},[old]);
      assert.deepEqual(old.skillProfile,oldProfile);
    }
  }
  assert.equal(seen.size,47);
});

test('オリオンの障壁は最大HP12%・3行動、ダメージを吸収して残量だけ減る（実戦）',()=>{
  function scenario(withBarrier){
    const g=fresh(),e=unit('map4_canopy_orion',firm);
    e.hp=e.maxHp=1000;e.def=1;e.spd=1;
    e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.kind==='barrier');
    const b=createBattle(d,g,{enemies:[e],seed:62});b.round=1;
    b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const actions=[];nextTurn(d,g,b,{onEnemyAction:(_,name)=>actions.push(name)});
    assert.deepEqual(actions,['星門の障壁']);
    assert.deepEqual(e.buffs.barrier,[120,3]);
    assert.equal(e.skillUses.map4_canopy_orion_barrier,1);
    if(!withBarrier)delete e.buffs.barrier;
    setPending(b,{type:'attack',target:0},{});resolvePending(d,g,b,true);
    return {hp:e.hp,remaining:e.buffs?.barrier?.[0]??0};
  }
  const before=scenario(false),after=scenario(true);
  assert.ok(before.hp<1000);
  assert.equal(after.hp-before.hp,Math.min(120,1000-before.hp));
  assert.equal(after.remaining,Math.max(0,120-(1000-before.hp)));
});

test('カエロスはHP60%で風の行動へ切り替え、MP/相性を変えず保存再開・回復でも戻らない',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(fresh());
  startRun(d,s,{dungeonId:'map1_grassland',stoneId:'00',seed:78});
  assert.equal(s.run.enemyTacticsRevision,currentEnemyTacticsRevision);
  s.updateRun(r=>{
    Object.assign(r,{dungeonId:firm,floor:6,battleIndex:0,state:'ready',route:structuredClone(d.dungeonFloors.filter(f=>f.dungeonId===firm))});
    delete r.bounty;
  });
  startNextBattle(d,s);
  const b=s.run.battle,e=b.enemies[0],old=makeEnemy(d,e.monsterId),mp=e.mp;
  b.round=2;e.hp=Math.floor(e.maxHp*.6);
  assert.equal(advanceRedesignPhase(e),true);
  assert.equal(e.redesignPhase,1);
  assert.equal(e.mp,mp);
  for(const k of ['weak','strongWeak','resist','immune','statusAffinity'])assert.deepEqual(e[k],old[k],k);
  assert.equal(redesignChoices(d,s.game,b,0,[0,1],maxHp).find(x=>x.skill.basic).skill.element,'wind');
  s.save();
  const reloaded=new GameSession({storage}), restarted=reloaded.run.battle,f=restarted.enemies[0];
  f.hp=f.maxHp;
  assert.equal(advanceRedesignPhase(f),false);
  assert.equal(redesignChoices(d,reloaded.game,restarted,0,[0,1],maxHp).find(x=>x.skill.basic).skill.element,'wind');
});

test('リュザンは後半に雷通常、沈黙なら原鱗の牙へ戻して別途優先予告を制限',()=>{
  const g=fresh(),e=unit('map4_den_ryuzan',den),b=createBattle(d,g,{enemies:[e],seed:47});
  b.round=2;
  assert.equal(redesignChoices(d,g,b,0,[0,1],maxHp).some(o=>o.skill.kind==='charge'),false);
  e.hp=Math.floor(e.maxHp/2);
  assert.equal(advanceRedesignPhase(e),true);
  let choices=redesignChoices(d,g,b,0,[0,1],maxHp);
  assert.deepEqual(choices.filter(o=>o.skill.basic).map(o=>[o.skill.element,o.skill.magic]),[['thunder',true]]);
  assert.equal(choices.find(o=>o.skill.kind==='charge').skill.priorityOnce,true);
  e.statuses.silence={turns:2};
  choices=redesignChoices(d,g,b,0,[0,1],maxHp);
  assert.deepEqual(choices.filter(o=>o.skill.basic).map(o=>[o.skill.name,o.skill.magic]),[['原鱗の牙',false]]);
  assert.equal(choices.some(o=>o.skill.kind==='charge'),false);
});

test('世代6の新行動も、公開済みのオリオン・ザイグ・カエロス通常攻撃対象2のルールを保持',()=>{
  for(const [site,floor,id] of [[firm,3,'map4_canopy_orion'],['map4_thundercrest',4,'map4_ridge_zaig'],[firm,6,'map4_canopy_caeloth']]){
    const storage=new MemoryStorage(),s=new GameSession({storage});
    s.startNew(fresh());startRun(d,s,{dungeonId:'map1_grassland',stoneId:'00',seed:7});
    s.updateRun(r=>{
      Object.assign(r,{dungeonId:site,floor,battleIndex:0,state:'ready',route:structuredClone(d.dungeonFloors.filter(f=>f.dungeonId===site))});
      delete r.bounty;
      r.enemyConceptRevision=0;
    });
    startNextBattle(d,s);
    const e=new GameSession({storage}).run.battle.enemies.find(e=>e.monsterId===id);
    const reference=unit(id,site);
    reference.skillProfile.skills=reference.skillProfile.skills.map(a=>a.basic?{...a,targets:2}:a);
    reassessEnemyProfile(reference,d.monsters.get(id).rank);
    assert.deepEqual(e.skillProfile.skills,reference.skillProfile.skills);
  }
});
