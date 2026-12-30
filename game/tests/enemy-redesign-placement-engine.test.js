import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../js/encounter.js';
import {createBattle,nextTurn,setPending,resolvePending} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {pinEnemyStatPreview,pinEnemyStatsForSite,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../js/enemy-action-order.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {applyBossRedesign,bossPlacementFor,bossReleaseReady} from '../js/enemy-redesign-bosses.js';
import {applyOrdinaryProfile} from '../js/enemy-ordinary-v2.js';
import {assignBossPassives,assignOrdinaryPassives} from '../js/enemy-redesign-passives.js';
import {applySpecialPlacement,specialDesignPlacementIds,specialReleaseReady} from '../js/enemy-redesign-special.js';
import {applyEnemyBehaviors} from '../js/enemy-redesign-runtime.js';

const data=await loadPublicGameData(),initial=createNewGame(data,defaultPartySpecs(data));
function placement(id,{candidate=false,old=false,unreleased=false}={}) {
  const p=bossPlacements[id],floor=p.floors[0],site=p.site,node=data.worldRoutes.nodes.find(n=>n.id===site);
  const run={...activeWorldEnemyCombatRules(data),dungeonId:site,floor,worldVersion:2};
  pinEnemyStatPreview(data,run);pinEnemyStatsForSite(data,run,node);pinEnemyActionCounts(data,run);
  if(old)delete run.enemyBossRevision;
  if(unreleased)run.enemyBossReleaseIds=run.enemyBossReleaseIds.filter(x=>x!==id);
  const live=enemyActionDataForRun(encounterStatsForRun(data,run),run);
  const enemies=p.bounty?makeWorldBountyOffer(live,site,floorRow(live,site,floor),node.bounties.find(x=>x.id===p.actors[0]),'all',()=>.123).enemies
    :makeEncounter(live,site,floor,()=>.123);
  applyEnemyTacticsForRun(run,enemies);
  if(candidate) {
    for(const e of enemies)if(applyOrdinaryProfile(e,p.star)){assignOrdinaryPassives(e,p.star);applySpecialPlacement(e);}
    assert.equal(applyBossRedesign(run,enemies),id);
    for(const e of enemies)if(e.redesignBossPlacement===id){assignBossPassives(e,id);applySpecialPlacement(e,id);}
  }else applyEnemyBehaviors(run,enemies,p.star);
  applyScopedBossBasicAttacks(run,enemies);
  assert.equal(bossPlacementFor(run,enemies),id);
  return {live,enemies};
}
test('候補145配置を公開編成で戦闘開始、全主役の初回枠を実戦エンジンで処理する（未公開候補を含む）',()=>{
  let starts=0,opportunities=0,executed=0,waits=0;
  for(const id of Object.keys(bossPlacements)){
    const {live,enemies}=placement(id,{candidate:true}),game=structuredClone(initial);
    // Only isolate mechanics from high-★ vs initial-★ lethality, not a balance trial.
    for(const enemy of enemies){enemy.str=enemy.mag=1;enemy.sureHit=true;}
    const b=createBattle(live,game,{enemies,seed:64000+starts});
    b.round=1;
    for(const [i,e] of enemies.entries())if(e.redesignBossPlacement===id){
      b.turn=null;b.pending=null;
      b.queue=[{side:'enemy',i},{side:'ally',i:0}];
      const events=[];let clock=b.enemyActionClock??0;
      nextTurn(live,game,b,{onEnemyAction:(_i,action)=>events.push(action)});
      assert.ok((b.enemyActionClock??0)>clock,id+' opportunity');
      if(events.length)executed++;else waits++;
      opportunities++;
    }
    for(const unit of [...b.enemies,...game.party])for(const field of ['hp','mp'])
      assert.ok(Number.isFinite(unit[field])&&unit[field]>=0,id+' '+field);
    starts++;
  }
  assert.equal(starts,145);assert.equal(opportunities,154);
  console.log({starts,opportunities,executed,waits});
});
test('公開準備済みだけを新版遠征に反映し、未公開・出発済みは以前の技に固定',()=>{
  for(const id of Object.keys(bossPlacements)){
    const fresh=placement(id),old=placement(id,{old:true});
    for(const mid of bossPlacements[id].actors){
      const a=fresh.enemies.find(e=>e.monsterId===mid),c=old.enemies.find(e=>e.monsterId===mid);
      assert.ok(a&&c,id);
      const released=bossReleaseReady.has(id)&&(!specialDesignPlacementIds.has(id)||specialReleaseReady.has(id));
      assert.equal(Boolean(a.redesignBossPlacement),released,id);
      assert.equal(c.redesignBossPlacement,undefined);
      if(!released)assert.deepEqual(a.skillProfile,c.skillProfile,id);
    }
  }
});


test('出発時に未対象だった配置は後続の公開リスト更新を受けない',()=>{
  const id=[...bossReleaseReady].find(i=>!specialDesignPlacementIds.has(i)||specialReleaseReady.has(i));
  assert.ok(id);
  const pinned=placement(id,{unreleased:true}),old=placement(id,{old:true}),fresh=placement(id);
  const actor=bossPlacements[id].actors[0];
  const at=r=>r.enemies.find(e=>e.monsterId===actor);
  assert.equal(at(fresh).redesignBossPlacement,id);
  assert.equal(at(pinned).redesignBossPlacement,undefined);
  assert.deepEqual(at(pinned).skillProfile,at(old).skillProfile);
});

test('最終公開候補145配置・特殊33配置・個別71枠に公開漏れがない',async()=>{
  const {individualPlacements}=await import('../js/enemy-redesign-boss-data.js');
  const {individualReleaseReady}=await import('../js/enemy-redesign-bosses.js');
  const {individualExtraReleaseReady}=await import('../js/enemy-redesign-individual-extra.js');
  assert.deepEqual([...bossReleaseReady].sort(),Object.keys(bossPlacements).sort());
  assert.equal(specialDesignPlacementIds.size,33);
  assert.ok([...specialDesignPlacementIds].every(id=>bossReleaseReady.has(id)&&specialReleaseReady.has(id)));
  const ordinary=new Set([...individualReleaseReady,...individualExtraReleaseReady]);
  let direct=0,linked=0;
  for(const [key,p] of Object.entries(individualPlacements)){
    const [mid,star]=key.split('@');
    const placements=Object.entries(bossPlacements).filter(([,x])=>x.star===+star&&x.actors.includes(mid));
    if(placements.length){assert.ok(placements.every(([id])=>bossReleaseReady.has(id)),key);linked++;}
    else{assert.ok(ordinary.has(p.id),key);direct++;}
  }
  assert.deepEqual({direct,linked},{direct:53,linked:18});
});
