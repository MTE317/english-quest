import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession,BattleSettlementSaveError} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn,setPending,resolvePending} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {magicUniqueSource} from '../js/magic-stone-economy.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {applyFormationChanges} from '../js/enemy-profile-v1.js';
const data=await loadPublicGameData();
const stamp=()=>1700000000000;
function fixture(id,{escort=null}={}){
 const p=bossPlacements[id],node=data.worldRoutes.nodes.find(n=>n.id===p.site),floor=p.floors[0];
 for(let seed=1700;seed<1820;seed++){
  const storage=new MemoryStorage(),session=new GameSession({storage,now:stamp});
  const g=createNewGame(data,defaultPartySpecs(data));
  g.gold=10_000_000;g.worldJourney.stones=data.worldRoutes.stones.map(x=>x.id);g.worldJourney.seen=data.worldRoutes.nodes.filter(x=>!x.pending).map(x=>x.key);
  assert(session.startNew(g));
  startRun(data,session,{dungeonId:node.id,worldStoneId:data.worldRoutes.stones.find(x=>x.region===(node.region??1)).id,stoneId:'00',seed});
  session.updateRun(run=>{
   run.floor=floor;run.battleIndex=run.route.find(x=>x.floor===floor).battles-1;
   delete run.bountyEncounter;delete run.battle;delete run.bounty;
   if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:run.battleIndex,optional:true};
  });
  startNextBattle(data,session);
  if(p.bounty)chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
  if(escort&&!session.run.battle.enemies.some(e=>e.monsterId===escort))continue;
  assert.ok(session.run.battle.enemies.some(e=>e.redesignBossPlacement===id&&e.redesignSpecial),id);
  return {session,storage};
 }
 throw Error('authored escort not sampled');
}
function player(data,g,b,i){
 b.turn={side:'ally',i:0};b.pending=null;b.queue=[{side:'ally',i:1}];
 setPending(b,{type:'attack',target:i},{wordId:'fixture'});resolvePending(data,g,b,true);
}
function opportunity(data,g,b,i,r){
 b.round=r;b.turn=null;b.pending=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];nextTurn(data,g,b);
}
function finish(session){
 session.updateRun(run=>{
  const b=run.battle;for(const e of b.enemies)if(e.hp>0)e.hp=0;
  b.result='win';b.pending=null;b.turn=null;
 });
}
function transformed(session,id){
 session.updateRun((run,g)=>{
  const b=run.battle,live=worldDataForRun(data,run),i=b.enemies.findIndex(e=>e.redesignBossPlacement===id&&e.redesignSpecial),e=b.enemies[i],s=e.redesignSpecial;
  for(const x of b.enemies){x.str=x.mag=1;x.evasion=0;x.def=x.res=0;x.immune=[];}
  b.round=1;
  if(s.kind==='split'){e.hp=Math.floor(e.maxHp*s.threshold/100);player(live,g,b,i);}
  else if(s.kind==='summon'){e.hp=Math.floor(e.maxHp*s.threshold/100);opportunity(live,g,b,i,2);}
  else if(s.kind==='fusion'){opportunity(live,g,b,i,2);assert.equal(e.redesignSpecialPending.kind,'fusion');player(live,g,b,i);opportunity(live,g,b,i,3);}
  else if(s.kind==='predation'){opportunity(live,g,b,i,2);assert.equal(e.redesignSpecialPending.kind,'predation');player(live,g,b,i);opportunity(live,g,b,i,3);}
  else assert.fail('unexpected mechanism '+s.kind);
  if(s.kind==='predation')assert.ok(b.enemies.some(e=>e.redesignRetirementReason==='predation'));
  else assert.ok(b.enemies.some(e=>e.redesignDerived===s.kind),id);
 });
}
for(const id of ['E087','E106','E070'])test(id+' actual transformed actors settle original rewards exactly once through save retry',()=>{
 const {session,storage}=fixture(id),control=fixture(id).session;
 transformed(session,id);finish(session);finish(control);
 const expected=afterBattle(data,control),before=structuredClone(session.state);
 session.store.write=()=>false;
 assert.throws(()=>afterBattle(data,session),BattleSettlementSaveError);assert.deepEqual(session.state,before);
 const resumed=new GameSession({storage,now:stamp}),actual=afterBattle(data,resumed);
 assert.deepEqual(actual.loot,expected.loot);
 assert.deepEqual(actual.growth,expected.growth);
 assert.deepEqual(resumed.game.catalog.defeats,control.game.catalog.defeats);
 assert.equal(resumed.run.battlesDone,1);
 assert.throws(()=>afterBattle(data,resumed),/まだ終わっていません/);
});
test('actual capture: retained original basic rewards but consumed escort is not a defeat or unique material source',()=>{
 const id='E142',escort='map20_grasel',{session,storage}=fixture(id,{escort}),control=fixture(id,{escort});
 const source=magicUniqueSource(escort).id;
 // At star 11 this seed succeeds on the four bounty attempts, then on
 // the ordinary escort attempt (.0140), even under the 20% threshold.
 for(const s of [session,control.session])s.updateRun(run=>{run.fixedEquipmentRng=2;});
 finish(control.session);
 // Find a controlled reward seed that actually pays the escort's unique
 // material in the untransformed control; zero output alone is not evidence.
 let reference,magicSeed;
 for(let seed=1;seed<=100;seed++){
  const mem=new MemoryStorage();mem.m=new Map(control.storage.m);
  const variant=new GameSession({storage:mem,now:stamp});
  variant.updateRun(run=>{run.magicStoneRewardRng=seed;});
  const result=afterBattle(data,variant);
  if(result.loot.materials.some(m=>m.id===source)){reference=result;magicSeed=seed;break;}
 }
 assert.ok(reference,'native control must actually award unique material');
 transformed(session,id);finish(session);
 session.updateRun(run=>{run.magicStoneRewardRng=magicSeed;});
 const resumed=new GameSession({storage,now:stamp}),result=afterBattle(data,resumed);
 assert.equal(resumed.game.catalog.defeats[escort],undefined);
 assert.equal(resumed.game.catalog.defeats.map20_xenova,1);
 assert.ok(!result.loot.materials.some(m=>m.id===source));
 assert.deepEqual(result.growth,reference.growth,'original basic EXP/AP is retained');
 assert.equal(result.loot.gold,reference.loot.gold,'original basic gold is retained');
 // Revision 6+ (individual draws): the captured escort is not defeated, so its own equipment
 // attempt is omitted; the original bounty draws remain unchanged.
 assert.equal(reference.loot.gear.length,result.loot.gear.length+1,'control escort earned one item');
 assert.deepEqual(result.loot.gear,reference.loot.gear.slice(0,-1),'original bounty loot role retained');
});

test('all 233 material sources exactly match current formations, fixed battles and bounty escort positions',()=>{
 const liveBySite=new Map();
 for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)){
  const ids=new Set(node.bounties?.map(x=>x.id));
  for(const bounty of node.bounties??[])for(const floor of bounty.floors)
   for(const [size,weight] of Object.entries(bounty.escortCounts))if(weight>0){
    for(const [members,w] of data.worldEnemyRedesign.bountyEscorts[[node.key,bounty.id,floor,'all',size].join('|')]??[])if(w>0)
     for(const id of members)ids.add(id);
   }
  for(const source of data.dungeonFloors.filter(r=>r.dungeonId===node.id)){
   const r=structuredClone(source);applyFormationChanges(r);
   for(const pattern of r.worldEncounter?.formation?.patterns??[])if(pattern.weight>0)
    for(const id of pattern.enemies)ids.add(id);
   for(const id of r.worldFixedEncounter?.enemies??[])ids.add(id);
  }
  liveBySite.set(node.id,ids);
 }
 let count=0;
 for(const source of MAGIC_STONE_UNIQUE_MATERIALS){
   const live=[...liveBySite].filter(([,ids])=>ids.has(source.enemyId)).map(([site])=>site).sort();
   assert.deepEqual(live,[...source.sites].sort(),source.id);count+=live.length;
 }
 assert.equal(MAGIC_STONE_UNIQUE_MATERIALS.length,233);
 assert.equal(count,262);
});
