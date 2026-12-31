import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty} from '../js/dungeon.js';
import {nextTurn,setPending,resolvePending} from '../js/battle.js';
import {worldDataForRun} from '../js/world-journey.js';
import {settleEnemySpecials,specialOnHpLoss} from '../js/enemy-redesign-special.js';
import {bossRecordDirectPlayerHit,bossChargeResolutionSkill} from '../js/enemy-redesign-bosses.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';
import {observedMonsterActions} from '../js/monster-knowledge.js';
import {catalogAction} from '../js/monster-catalog-details.js';

const data=await loadPublicGameData();
function start(id,{old=false,seed=117}={}){
  const p=bossPlacements[id],storage=new MemoryStorage(),session=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  session.startNew(game);startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed});
  assert.equal(session.run.enemyBossRevision,1);
  session.updateRun(run=>{
    if(old)delete run.enemyBossRevision;
    const node=data.worldRoutes.nodes.find(n=>n.id===p.site);
    const floor=p.floors[0];
    Object.assign(run,{dungeonId:p.site,route:structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
    delete run.bounty;delete run.bountyEncounter;delete run.battle;
    if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
  });
  const b=startNextBattle(data,session);
  if(p.bounty){
    assert.equal(b,null);
    assert.equal(session.run.state,'bounty_choice');
    chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
  }
  return {storage,session};
}


function opportunities(id,round,slots=3,opts){
 const ctx=start(id,opts), {session}=ctx, b=session.run.battle;
 const i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
 assert.ok(e,id);e.str=e.mag=1;
 const act=(r,n=slots)=>{
  b.round=r;b.turn=null;b.queue=[...Array.from({length:n},()=>({side:'enemy',i})),{side:'ally',i:0}];
  const seen=[];nextTurn(worldDataForRun(data,session.run),session.game,b,{onEnemyAction:(_,name)=>seen.push(name)});
  return seen;
 };
 return {...ctx,b,i,e,act};
}
for(const id of ['E036','E038'])test(id+' places sweep at most once before reservation and uses only claws while reserved',()=>{
 const {e,act}=opportunities(id,1);
 const actions=[...act(1),...act(2),...act(3)];
 assert.ok(actions.filter(x=>x==='薙ぎ払い打撃').length<=1);
 assert.ok(e.redesignExtraC.ashPending);
 assert.ok(act(4).every(x=>x==='灰翼の爪'));
});
test('E042 integrates single-target light and limits lighting to once per round',()=>{
 const {e,b,i,act}=opportunities('E042',1);
 assert.equal(e.skillProfile.skills.find(x=>x.name==='光弾').targets,1);
 assert.ok(act(1).every(x=>x==='光弾'));
 assert.equal(e.redesignExtraC.stars,1);
 act(2);assert.equal(e.redesignExtraC.stars,2);assert.ok(e.redesignExtraC.rainPending);
 const rain=e.skillProfile.skills.find(x=>x.name==='星泉の光雨');
 b.redesignPlayerActions=10;bossRecordDirectPlayerHit(b,i,{element:'dark',damage:1});
 bossRecordDirectPlayerHit(b,i,{element:'dark',damage:1});assert.equal(e.redesignExtraC.stars,1);
 assert.equal(bossChargeResolutionSkill(b,i,rain,[]).power,rain.power*.75);
 b.redesignPlayerActions++;bossRecordDirectPlayerHit(b,i,{element:'dark',damage:1});
 assert.equal(bossChargeResolutionSkill(b,i,rain,[]).targets,1);
});
test('E041 uses charged discharge on the next round and suppresses frequency stacking',()=>{
 const {b,e,i,act}=opportunities('E041',1);
 const first=act(1);assert.ok(first.includes('雷角突き'));assert.equal(e.redesignExtraC.zReady,2);
 bossRecordDirectPlayerHit(b,i,{element:'earth',damage:1});
 assert.equal(e.redesignExtraC.zWeak,true);
 const second=act(2);assert.equal(second[0],'雷角の震天');
 assert.equal(second.filter(x=>x==='雷角の震天').length,1);
});

for (const [id,passive,skill] of [
 ['E035','K35','暗海の圧潰'], ['E060','K60','封骸の破壊拳'],
 ['E062','K62','魔弾'], ['E115','K115','万象の終章'],
]) test(id+' enters the authored passive on a real new expedition, not an old expedition',()=>{
 const {e}=opportunities(id,1);
 assert.ok(e.redesignPassives?.some(p=>p.id===passive),JSON.stringify(e.redesignPassives));
 assert.ok(e.skillProfile.skills.some(s=>s.name===skill));
 const previous=start(id,{old:true}).session.run.battle;
 assert.ok(!previous.enemies.some(u=>u.redesignBossPlacement===id));
});

test('E009 starts with one wide opener and reserves the first charge before the conditional second',()=>{
 const {b,e,act,session}=opportunities('E009',1,2);
 const first=act(1);
 assert.deepEqual(first,['荊冠の一閃','荊冠の一閃']);
 assert.equal(b.redesignBossRound?.all,1);
 assert.equal(e.actionCount,2);
 act(2);
 assert.equal(e.redesignCharge?.skill.name,'王墓砕き');
 delete e.redesignCharge; b.redesignBossLastResolution=3;
 e.hp=Math.floor(e.maxHp*.55);
 act(4);assert.equal(e.redesignCharge,undefined);
 b.enemies.filter(u=>u!==e).slice(0,2).forEach(u=>u.hp=0);
 act(5);
 assert.equal(e.redesignCharge?.skill.name,'夜冠の奔流');
 assert.equal(session.run.battle.enemies.length,5);
});

test('E009 alternates its mixed-room attacks and escorts choose legal defense',()=>{
 const {b,e,i,act,session}=opportunities('E009',1,2);
 act(1);act(2);
 delete e.redesignCharge; b.redesignBossLastResolution=3;
 assert.ok(act(4).includes('黒冠の勅令'));
 assert.ok(act(5).includes('荊鎖'));
 e.hp=Math.floor(e.maxHp*.60);
 const support=['m04_007','cursed_idol'].map(id=>b.enemies.findIndex(x=>x.monsterId===id));
 assert.ok(support.every(j=>j>=0));
 b.round=6;b.turn=null;b.queue=[...support.map(j=>({side:'enemy',i:j})),{side:'ally',i:0}];
 const observed=[];
 nextTurn(worldDataForRun(data,session.run),session.game,b,{onEnemyAction:(_,name)=>observed.push(name)});
 assert.deepEqual(observed,['骨盾の構え','闇鏡']);
 assert.ok(i>=0);
});

test('E105 fails the seal and follows up with collapse, not the wave',()=>{
 const {e,act}=opportunities('E105',1,3);
 const seal=e.skillProfile.skills.find(s=>s.name==='刻の封鎖');
 seal.ailments[0].rate=0;
 const observed=act(1);
 assert.ok(observed.includes('時の崩落'),JSON.stringify(observed));
 assert.ok(!observed.includes('停止の波'));
});
test('E105 succeeds at applying stun, then targets a different hero',()=>{
 const {b,e,i,session}=opportunities('E105',1,2);
 const seal=e.skillProfile.skills.find(s=>s.name==='刻の封鎖');
 seal.ailments[0].rate=99;e.sureHit=true;
 b.round=1;b.turn=null;
 b.queue=[{side:'enemy',i},{side:'enemy',i},...b.allies.map((_,i)=>({side:'ally',i}))];
 const observed=[];
 nextTurn(worldDataForRun(data,session.run),session.game,b,{onEnemyAction:(_,name)=>observed.push(name)});
 assert.deepEqual(observed,['刻の封鎖','静止の指先']);
 const original=e.redesignExtraC.enrosAttempt;
 assert.equal(original.stunned,true);
 assert.notEqual(e.redesignBossState.hits['静止の指先'].target,original.target);
});

test('E055 uses one non-damaging gravity action, then focuses the slowed target',()=>{
 const {b,e,i,act,session}=opportunities('E055',1,2);
 act(1);
 const hp=session.game.party.map(x=>x.hp),mp=e.mp;
 assert.deepEqual(act(2,1),['昇降機の重力波']);
 assert.deepEqual(session.game.party.map(x=>x.hp),hp);
 assert.equal(e.mp,mp-3);
 const t=e.redesignExtraC.gravityTarget;
 assert.equal(b.allies[t].redesignGravitySpeedRound,3);
 const action=catalogAction(data,observedMonsterActions(session.game,e).find(s=>s.kind==='speedDisrupt'));
 assert.equal(action.kind,'弱体化');
 assert.equal(action.target,'単体');
 assert.equal(action.effect,'次の巡に行動が遅くなる');
 assert.deepEqual(act(2,1),['昇降塔の押槍']);
 assert.equal(e.redesignBossState.hits['昇降塔の押槍'].target,t);
 assert.equal(e.redesignBossState.records['昇降機の重力波'].count,1);
 // Advance the same state down the real round transition.
 b.turn=null;b.queue=[];
 nextTurn(worldDataForRun(data,session.run),session.game,b);
 assert.equal(b.round,3);assert.equal(b.allies[t].redesignGravitySpeedRound,undefined);
 assert.ok(act(4).every(name=>name!=='昇降機の重力波'));
 assert.equal(b.enemies[i].actionCount,3);
});

function lufelisWith(escorts){
 for(let seed=115;seed<147;seed++){
  const ctx=opportunities('E110',1,1,{seed});
  if(Boolean(ctx.e.redesignBossInitialAllies.length)===escorts)return ctx;
 }
 assert.fail('No matching natural escort configuration');
}
test('E110 independently branches solo support and with-escort shield break',()=>{
 const solo=lufelisWith(false);
 solo.b.round=1;solo.b.turn=null;
 solo.b.queue=[{side:'enemy',i:solo.i},{side:'ally',i:0},{side:'enemy',i:solo.i}];
 const soloOpen=[];
 nextTurn(worldDataForRun(data,solo.session.run),solo.session.game,solo.b,{onEnemyAction:(_,name)=>soloOpen.push(name)});
 assert.deepEqual(soloOpen,['書護の守勢']);
 assert.equal(solo.e.buffs.res[0],.15);
 solo.act(1);assert.equal(solo.e.buffs.res,undefined);
 solo.act(2);
 assert.equal(solo.e.redesignCharge?.skill.name,'聖典の奔流');
 assert.equal(bossChargeResolutionSkill(solo.b,solo.i,solo.e.redesignCharge.skill,[]).targets,2);
 const {b,e,i,session,act}=lufelisWith(true);
 assert.deepEqual(act(1),['守護の障壁']);
 const target=e.redesignExtraC.lufGuardTarget;
 const guard=b.enemies[target];
 assert.ok(guard?.buffs.barrier?.[0]>0);
 act(2);assert.equal(e.redesignCharge?.skill.name,'聖典の奔流');
 // A real player attack depletes the guarded companion's shield after reservation.
 guard.buffs.barrier[0]=1;guard.evasion=0;guard.weak=[];guard.strongWeak=[];guard.immune=[];guard.def=0;
 b.turn={side:'ally',i:0};b.pending=null;b.queue=[{side:'ally',i:1}];
 setPending(b,{type:'attack',target},{});
 resolvePending(worldDataForRun(data,session.run),session.game,b,true);
 assert.equal(e.redesignExtraC.lufBarrierBroken,true);
 assert.equal(bossChargeResolutionSkill(b,i,e.redesignCharge.skill,[]).targets,1);
});

test('E110 natural expiration preserves two victims, but losing the guarded companion does not',()=>{
 const {b,e,i,session,act}=lufelisWith(true);
 act(1);
 const target=e.redesignExtraC.lufGuardTarget, guard=b.enemies[target];
 guard.buffs.barrier[1]=1;
 guard.str=guard.mag=1;b.round=2;b.turn=null;b.queue=[{side:'enemy',i:target},{side:'ally',i:0}];
 nextTurn(worldDataForRun(data,session.run),session.game,b);
 assert.equal(guard.buffs.barrier,undefined);
 assert.equal(e.redesignExtraC.lufBarrierBroken,undefined);
 act(2);assert.equal(e.redesignCharge?.skill.name,'聖典の奔流');
 assert.equal(bossChargeResolutionSkill(b,i,e.redesignCharge.skill,[]).targets,2);
 guard.hp=0;
 assert.equal(bossChargeResolutionSkill(b,i,e.redesignCharge.skill,[]).targets,1);
 b.round=e.redesignCharge.round;b.turn=null;b.queue=[];
 e.sureHit=true;e.mag=60;e.spd=1;
 const before=session.game.party.map(p=>p.hp);
 const observed=[];
 nextTurn(worldDataForRun(data,session.run),session.game,b,{onEnemyAction:(_,name)=>observed.push(name)});
 assert.ok(observed.includes('聖典の奔流'));
 assert.equal(before.filter((hp,j)=>hp>session.game.party[j].hp).length,1);
});
