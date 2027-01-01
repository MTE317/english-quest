import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeEnemy,createBattle,nextTurn,setPending,resolvePending,battleStats,masterCleanseEnemy} from '../js/battle.js';
import {advanceRedesignPhase,redesignChoices} from '../js/enemy-actions-v2.js';
import {maxHp} from '../js/character.js';
import {observedMonsterActions,learnMonsterAction} from '../js/monster-knowledge.js';
import {catalogAction} from '../js/monster-catalog-details.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {applyEnemyTacticsForRun,currentEnemyTacticsRevision} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV5} from '../js/enemy-tactics-map3.js';
import {enemyTacticsSitesV6} from '../js/enemy-tactics-map4.js';
import {enemyTacticsSitesV7} from '../js/enemy-tactics-map5.js';
import {enemyTacticsSitesV1} from '../js/enemy-tactics-rollout.js';
import {enemyTacticsSitesV2} from '../js/enemy-tactics-map1-woods-road-hill.js';
import {enemyTacticsSitesV3} from '../js/enemy-tactics-map1-complete.js';
import {enemyTacticsSitesV4} from '../js/enemy-tactics-map2.js';

const d=await loadLiveData();
const fresh=()=>createNewGame(d,defaultPartySpecs(d));
const site=id=>Object.keys(enemyTacticsSitesV7).find(k=>enemyTacticsSitesV7[k].includes(id));
function unit(id){
  const e=makeEnemy(d,id);applyEnemyTacticsForRun({dungeonId:site(id),enemyTacticsRevision:7},[e]);return e;
}
function enemyAct(g,b){
  b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const used=[]; nextTurn(d,g,b,{onEnemyAction:(_,name)=>used.push(name)});return used;
}
test('MAP5全9地点54種、およびMAP1〜5の45地点236体すべてで行動だけを置換',()=>{
  const now=d.worldRoutes.nodes.filter(n=>n.id.startsWith('map5_')), seen=new Set();
  assert.equal(now.length,9);
  for(const n of now){
    const actual=enemyTacticsSitesV7[n.id];
    assert.deepEqual(new Set(actual.filter(id=>id!=='map4_melt_volk'||n.id!=='map5_alloy_vault')),new Set([...n.sections.flatMap(s=>s.pool).filter(id=>!d.monsters.get(id).skillProfile?.strongExpansion),...n.bounties.map(b=>b.id),...Object.values(n.fixedBattles).flatMap(f=>f.enemies)]));
    for(const id of actual){
      seen.add(id);
      const was=makeEnemy(d,id),next=structuredClone(was),prev=structuredClone(was);
      applyEnemyTacticsForRun({dungeonId:n.id,enemyTacticsRevision:7},[next]);
      applyEnemyTacticsForRun({dungeonId:n.id,enemyTacticsRevision:6},[prev]);
      assert.deepEqual(was,prev);
      const {skillProfile:p,...a}=was,{skillProfile:q,...b}=next;
      assert.deepEqual(a,b);
      assert.equal(q.skills.reduce((sum,s)=>sum+s.weight,0),100,id);
      for(const s of q.skills){
        if(['heal','buff','barrier'].includes(s.kind))assert.ok(s.rate>0,id);
        if(s.element)assert.ok(d.elements.has(s.element),id);
        if(s.kind==='resource')assert.ok(s.resourceDelta>0,id);
        for(const status of s.ailments??[])assert.ok(d.statusEffects.has(status.id),id);
      }
    }
  }
  assert.equal(seen.size,54);
  const manifests=[enemyTacticsSitesV1,enemyTacticsSitesV2,enemyTacticsSitesV3,enemyTacticsSitesV4,enemyTacticsSitesV5,enemyTacticsSitesV6,enemyTacticsSitesV7];
  assert.deepEqual(new Set(d.worldRoutes.nodes.filter(n=>(n.region??1)<=5).map(n=>n.id)),new Set(manifests.flatMap(m=>Object.keys(m))));
  const allIds=new Set(manifests.flatMap(m=>Object.values(m).flat()));
  assert.deepEqual(allIds,new Set(Object.keys(d.worldEnemyRedesign.enemies)));
  assert.equal(allIds.size,236);
});
test('バスティオンは出力を2まで蓄積、MP不足では維持、予告開始時のみ支払い、公開済み解除処理で消える',()=>{
  const g=fresh(), e=unit('map5_foundry_bastion'), b=createBattle(d,g,{enemies:[e],seed:4});
  const quality=e.skillProfile.skills;const resource=quality.find(s=>s.kind==='resource');
  e.skillProfile.skills=[resource];e.mp=28;e.mpRegen=0;e.str=e.mag=4;b.round=1;
  assert.deepEqual(enemyAct(g,b),['炉心出力上昇']);assert.equal(e.buffs.coreOutput[0],1);
  b.round=3;assert.deepEqual(enemyAct(g,b),['炉心出力上昇']);assert.equal(e.buffs.coreOutput[0],2);
  assert.equal(e.mp,22);
  e.skillProfile.skills=quality.filter(s=>s.basic||s.kind==='charge');
  e.mp=6;b.round=4;
  assert.deepEqual(enemyAct(g,b),['炉心の臂鎚']);
  assert.equal(e.buffs.coreOutput[0],2);
  assert.equal(masterCleanseEnemy(e,1),1);assert.equal(e.buffs.coreOutput,undefined);
  e.buffs.coreOutput=[2,999];e.mp=7;b.round=5;
  assert.deepEqual(enemyAct(g,b),['魔力を集めている']);
  assert.equal(e.buffs.coreOutput,undefined);assert.equal(e.mp,0);
  assert.equal(e.redesignCharge.skill.name,'炉心暴走');
  const packed=JSON.parse(JSON.stringify(e));assert.equal(packed.buffs.coreOutput,undefined);assert.equal(packed.redesignCharge.skill.name,'炉心暴走');
});
test('ヴェルティグのDEF・RES防護は片方だけ、アーコンのSPD低下は対象の3行動で終わる',()=>{
  const g=fresh(),v=unit('map5_core_vertig'),b=createBattle(d,g,{enemies:[v],seed:7});
  const a=v.skillProfile.skills.filter(s=>s.kind==='buff');
  v.skillProfile.skills=[a.find(s=>s.stat==='def')];b.round=1;
  assert.ok(enemyAct(g,b).length);assert.ok(v.buffs.def);
  v.skillProfile.skills=[a.find(s=>s.stat==='res')];b.round=2;
  assert.ok(enemyAct(g,b).length);assert.ok(v.buffs.res);assert.equal(v.buffs.def,undefined);
  const moves=g.party.map(m=>m.hp);assert.ok(moves.every(h=>h>0));
  const arkon=unit('map5_tower_arkon');
  arkon.skillProfile.skills=arkon.skillProfile.skills.filter(s=>s.targetDebuff);
  arkon.skillProfile.skills[0].targetDebuff.chance=1;arkon.mag=3;arkon.sureHit=true;
  const c=createBattle(d,g,{enemies:[arkon],seed:19});c.round=1;
  const old=g.party.map((_,i)=>battleStats(d,g,c,i).spd);
  // Earlier observation before the secondary-effect metadata was retained.
  const {targetDebuff:ignored,...oldSkill}=arkon.skillProfile.skills[0];
  learnMonsterAction(g,arkon,oldSkill);
  assert.equal(observedMonsterActions(g,arkon).length,1);
  assert.deepEqual(enemyAct(g,c),['重力圧']);
  const target=c.allies.findIndex(x=>Object.values(x.masterEffects??{}).some(e=>e.label==='素早さ低下'));
  assert.ok(target>=0);assert.ok(battleStats(d,g,c,target).spd<old[target]);
  const records=observedMonsterActions(g,arkon);
  assert.equal(records.length,1,'same technique observation enriched without duplicate');
  assert.equal(catalogAction(d,records[0]).effect,'素早さ低下');
  assert.equal(catalogAction(d,JSON.parse(JSON.stringify(records[0]))).effect,'素早さ低下');
  for(let i=0;i<3;i++){
    c.turn={side:'ally',i:target};
    setPending(c,{type:'redesignGuard'},{});resolvePending(d,g,c,true);
  }
  assert.equal(battleStats(d,g,c,target).spd,old[target]);
});
test('アズラヴェルはHPを跨いだら終盤へ一度で移行、回復や保存再開で戻らない',()=>{
  const storage=new MemoryStorage(),segment=site('map5_null_azravel'),s=new GameSession({storage});
  s.startNew(fresh());startRun(d,s,{dungeonId:'map1_grassland',stoneId:'00',seed:333});
  assert.equal(s.run.enemyTacticsRevision,currentEnemyTacticsRevision);
  const node=d.worldRoutes.nodes.find(n=>n.id===segment);
  const floor=Number(Object.entries(node.fixedBattles).find(([,f])=>f.boss==='map5_null_azravel')[0]);
  s.updateRun(r=>{
    Object.assign(r,{dungeonId:segment,floor,battleIndex:0,state:'ready',route:structuredClone(d.dungeonFloors.filter(f=>f.dungeonId===segment))});
    delete r.bounty;
  });
  startNextBattle(d,s);
  const b=s.run.battle,e=b.enemies[0];b.round=3;
  const choices=()=>redesignChoices(d,s.game,b,0,[0,1],maxHp);
  assert.ok(choices().some(x=>x.skill.kind==='barrier'));
  assert.ok(!choices().some(x=>x.skill.kind==='charge'));
  e.hp=Math.floor(e.maxHp*.35);
  const mp=e.mp;assert.equal(advanceRedesignPhase(e),true);assert.equal(e.redesignPhase,2);
  assert.ok(!choices().some(x=>x.skill.kind==='barrier'));assert.ok(choices().some(x=>x.skill.kind==='charge'));
  assert.equal(e.mp,mp);
  s.save();
  const reloaded=new GameSession({storage}),foe=reloaded.run.battle.enemies[0];foe.hp=foe.maxHp;
  assert.equal(advanceRedesignPhase(foe),false);assert.equal(foe.redesignPhase,2);
});

test('バスティオンの出力は実際に麻痺で行動失敗した場合だけ消える',()=>{
  let failures=0, successes=0;
  for(let seed=1;seed<=24;seed++){
    const g=fresh(), e=unit('map5_foundry_bastion');
    e.skillProfile.skills=e.skillProfile.skills.filter(s=>s.basic);
    e.statuses.paralysis={turns:3};
    e.buffs.coreOutput=[2,999];
    e.str=4;
    const b=createBattle(d,g,{enemies:[e],seed:seed*1307});b.round=1;
    const actions=enemyAct(g,b);
    if(b.log.some(l=>l===e.name+'は麻痺で動けない')){
      failures++;assert.equal(e.buffs.coreOutput,undefined);assert.deepEqual(actions,[]);
    }else{
      successes++;assert.equal(e.buffs.coreOutput[0],2);
    }
  }
  assert.ok(failures&&successes);
});
