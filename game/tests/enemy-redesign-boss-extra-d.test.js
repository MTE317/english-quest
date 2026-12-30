import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {defaultPartySpecs,createNewGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn,setPending,resolvePending} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {extraDReleaseReady,extraDChoice,extraDObserveIsolation,extraDChargeReady,extraDAdaptAllowed,extraDResonanceAllowed} from '../js/enemy-redesign-boss-extra-d.js';
import {passiveAttackMultiplier,passiveTrackHit,passiveEndAction,passiveDamageFactor} from '../js/enemy-redesign-passives.js';
const d=await loadPublicGameData();
function start(id,want){
 const p=bossPlacements[id];
 for(let seed=1;seed<=120;seed++){
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(createNewGame(d,defaultPartySpecs(d)));startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
  session.updateRun(run=>{
   const node=d.worldRoutes.nodes.find(n=>n.id===p.site),floor=p.floors[0];
   Object.assign(run,{dungeonId:p.site,route:structuredClone(d.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
   delete run.bounty;delete run.bountyEncounter;delete run.battle;
   if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
  });
  startNextBattle(d,session);
  if(p.bounty)chooseWorldBounty(d,session,'challenge',session.run.bountyEncounter.instanceId);
  if(want&&!session.run.battle.enemies.some(e=>e.monsterId===want))continue;
  return {storage,session};
 }
 throw Error('could not sample authored escort: '+want);
}
const idx=(b,id)=>b.enemies.findIndex(e=>e.monsterId===id);
function act(session,turnId,r,{before=()=>{}}={}){
 const names=[];
 session.updateRun((run,g)=>{
  const b=run.battle,i=idx(b,turnId),e=b.enemies[i];
  for(const x of b.enemies)x.str=x.mag=1;
  e.mp=e.maxMp=100;b.round=r;b.turn=null;b.pending=null;
  before(b,e,g);
  b.queue=[{side:'enemy',i},{side:'ally',i:0}];
  nextTurn(worldDataForRun(d,run),g,b,{onEnemyAction:(_,n)=>names.push(n)});
 });
 return names;
}
test('4配置の公開開始、実初手・保存再開',()=>{
 for(const id of extraDReleaseReady){
  const {session,storage}=start(id);
  const b=session.run.battle;
  for(const p of bossPlacements[id].actors){
   assert.ok(b.enemies.some(e=>e.monsterId===p&&e.redesignBossPlacement===id));
   assert.ok(act(session,p,1).length,id);
  }
  assert.ok(new GameSession({storage}).run.battle.enemies.some(e=>e.redesignBossPlacement===id),id);
 }
});
test('E134 actual: barrier to blade even if shield lower HP; guard crown, then blade; command after blade falls',()=>{
 const {session,storage}=start('E134');
 assert.deepEqual(act(session,'map18_zalvan',1,{before:b=>{b.enemies[idx(b,'map18_morgna')].hp=1;}}),['黒冠の加護']);
 let b=session.run.battle,blade=idx(b,'map18_dolve'),crown=idx(b,'map18_zalvan'),shield=idx(b,'map18_morgna');
 assert.ok(b.enemies[blade].buffs.barrier[0]>0);assert.ok(!b.enemies[shield].buffs.barrier);
 assert.deepEqual(act(session,'map18_morgna',1),['骸盾の陣']);
 assert.equal(session.run.battle.enemies[shield].redesignCover.target,crown);
 // Shield's old cover expired naturally in the controlled later round.
 const resumed=new GameSession({storage});
 assert.deepEqual(act(resumed,'map18_morgna',4,{before:b=>{b.enemies[crown].hp=0;}}),['骸盾の陣']);
 assert.equal(resumed.run.battle.enemies[shield].redesignCover.target,blade);
 const fresh=start('E134').session;
 assert.deepEqual(act(fresh,'map18_zalvan',2,{before:b=>{b.enemies[idx(b,'map18_dolve')].hp=0;}}),['葬送の命令']);
});
test('E139 actual: flag barriers sword, hammer covers spear, no target overlap; after one attacker falls flag attacks',()=>{
 const {session,storage}=start('E139');
 assert.deepEqual(act(session,'map19_verdi',1,{before:b=>{b.enemies[idx(b,'map19_sein')].hp=1;}}),['翠旗の守勢']);
 let b=session.run.battle,sword=idx(b,'map19_regva'),spear=idx(b,'map19_sein'),hammer=idx(b,'map19_dolk');
 assert.ok(b.enemies[sword].buffs.barrier);assert.ok(!b.enemies[spear].buffs.barrier);
 assert.deepEqual(act(session,'map19_dolk',1),['金剛の守り']);
 assert.equal(session.run.battle.enemies[hammer].redesignCover.target,spear);
 const resumed=new GameSession({storage});
 assert.notEqual(act(resumed,'map19_verdi',4,{before:b=>{b.enemies[spear].hp=0;delete b.enemies[sword].buffs.barrier;}})[0],'翠旗の守勢');
 assert.deepEqual(act(resumed,'map19_dolk',4),['金剛の守り']);
 assert.equal(resumed.run.battle.enemies[hammer].redesignCover.target,sword);
});
test('E139 actual charge priority sword then spear, ordinary formation caps remain',()=>{
 const {session}=start('E139');
 assert.notEqual(act(session,'map19_sein',2)[0],'力をためている');
 assert.equal(act(session,'map19_regva',2)[0],'力をためている');
 assert.notEqual(act(session,'map19_sein',2)[0],'力をためている');
 session.updateRun((run,g)=>{
  const b=run.battle;b.round=3;b.turn=null;b.pending=null;b.queue=[];
  nextTurn(worldDataForRun(d,run),g,b);
  assert.equal(b.enemies[idx(b,'map19_regva')].redesignBossState.records['紅蓮の大太刀'].resolved,true);
 });
 assert.equal(act(session,'map19_sein',5)[0],'力をためている');
});
test('E122 actual support reply consumes one attack and delays charge release in same R',()=>{
 const {session,storage}=start('E122','map16_golde');
 const b=session.run.battle,garg=idx(b,'map16_gargano'),golde=idx(b,'map16_golde');
 assert.notEqual(act(session,'map16_gargano',2)[0],'力をためている');
 assert.equal(act(session,'map16_gargano',4)[0],'力をためている');
 session.updateRun((run,g)=>{
  const b=run.battle,main=b.enemies[garg],escort=b.enemies[golde],data=worldDataForRun(d,run);
  b.round=5;escort.redesignCover={target:garg,remaining:1,expiresRound:5};escort.def=0;escort.evasion=0;
  // Actual correct player attack redirected to the escort, then the real
  // reply skill consumes a genuinely armed E07.
  for(let seed=1;seed<=30&&!escort.redesignPassiveState?.effects?.E07;seed++){
   escort.redesignCover={target:garg,remaining:1,expiresRound:5};b.rng=seed;b.turn={side:'ally',i:0};b.pending=null;
   setPending(b,{type:'attack',target:garg},{wordId:'fixture'});resolvePending(data,g,b,true);
  }
  assert.ok(escort.redesignPassiveState.effects.E07);
  escort.mp=escort.maxMp=100;escort.skillProfile.skills=escort.skillProfile.skills.filter(s=>s.name==='逆岩打ち'||s.basic);
  b.queue=[{side:'enemy',i:golde},{side:'ally',i:0}];b.turn=null;b.pending=null;
  nextTurn(data,g,b);
  assert.equal(main.redesignBossExtraD.replyRound,5);
  b.queue=[];b.turn=null;b.pending=null;nextTurn(data,g,b);
  assert.equal(main.redesignCharge.round,6);
 });
 const resumed=new GameSession({storage});assert.equal(resumed.run.battle.enemies[garg].redesignCharge.round,6);
});
test('E122 Torna cannot resonate; E135 actual death explosion gates charge and delayed B08',()=>{
 const t=start('E122','map16_torna');
 assert.equal(extraDResonanceAllowed(t.session.run.battle,t.session.run.battle.enemies.find(e=>e.monsterId==='map16_torna')),false);
 const {session,storage}=start('E135','map18_vagro');
 const b=session.run.battle,main=idx(b,'map18_vernas'),escort=idx(b,'map18_vagro');
 assert.equal(extraDAdaptAllowed(b,b.enemies[main]),false);
 session.updateRun((run,g)=>{
  const b=run.battle,e=b.enemies[escort],data=worldDataForRun(d,run);
  b.round=2;e.hp=1;e.def=0;e.evasion=0;
  for(let seed=1;seed<=30&&e.hp>0;seed++){
   b.rng=seed;b.turn={side:'ally',i:0};b.pending=null;setPending(b,{type:'attack',target:escort},{wordId:'fixture'});resolvePending(data,g,b,true);
  }
  assert.equal(e.hp,0);assert.equal(e.redesignPassiveState.used.F03,1);
  assert.equal(b.enemies[main].redesignBossExtraD.reactionRound,2);
  assert.equal(b.enemies[main].redesignBossExtraD.isolatedRound,2);
  assert.equal(extraDAdaptAllowed(b,b.enemies[main]),false);
 });
 assert.notEqual(act(session,'map18_vernas',2)[0],'魔力を集めている');
 const resumed=new GameSession({storage});assert.equal(act(resumed,'map18_vernas',3)[0],'魔力を集めている');
 const after=resumed.run.battle;assert.equal(extraDAdaptAllowed(after,after.enemies[main]),true);
});
test('E135 B08 records only post-isolation settled direct hits; reaction-round guard holds',()=>{
 const {session}=start('E135','map18_kaldi'),b=session.run.battle,e=b.enemies[idx(b,'map18_vernas')];
 const g={party:[{hp:100}]};b.round=1;
 passiveTrackHit(b,e,{actor:0,dealt:100,magic:false,elements:['slash']});passiveEndAction(b,g,{});
 assert.equal(e.redesignPassiveState.effects.B08,undefined);
 b.enemies[idx(b,'map18_kaldi')].hp=0;extraDObserveIsolation(b);
 passiveTrackHit(b,e,{actor:0,dealt:100,magic:false,elements:['slash']});passiveEndAction(b,g,{});
 assert.equal(e.redesignPassiveState.effects.B08,undefined);
 b.round=2;passiveTrackHit(b,e,{actor:0,dealt:100,magic:false,elements:['slash']});passiveEndAction(b,g,{});
 assert.equal(e.redesignPassiveState.effects.B08.element,'slash');
 assert.equal(passiveDamageFactor(b,e,{element:'slash'}),.75);
});
