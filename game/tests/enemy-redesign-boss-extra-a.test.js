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
import {extraAReleaseReady,extraAChoice,extraARecordChoice,extraAFinishChoice,extraAEndRound,extraAChargeReady,extraAReactionAllowed} from '../js/enemy-redesign-boss-extra-a.js';
const d=await loadPublicGameData();
function start(id){
 const p=bossPlacements[id],storage=new MemoryStorage(),session=new GameSession({storage});
 session.startNew(createNewGame(d,defaultPartySpecs(d)));startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
 session.updateRun(run=>{
  const node=d.worldRoutes.nodes.find(n=>n.id===p.site),floor=p.floors[0];
  Object.assign(run,{dungeonId:p.site,route:structuredClone(d.dungeonFloors.filter(r=>r.dungeonId===p.site)),floor,battleIndex:0,state:'ready'});
  delete run.bounty;delete run.bountyEncounter;delete run.battle;
  if(p.bounty)run.bounty={...structuredClone(node.bounties.find(x=>x.id===p.actors[0])),monsterId:p.actors[0],floor,battle:0,optional:true};
 });
 startNextBattle(d,session);
 if(p.bounty)chooseWorldBounty(d,session,'challenge',session.run.bountyEncounter.instanceId);
 return {storage,session};
}
function fixture(id){
 const {storage,session}=start(id),b=session.run.battle,index=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[index];
 assert.ok(e,id);
 b.round=2;e.mp=e.maxMp=100;
 const option=(round,names=e.skillProfile.skills.map(s=>s.name))=>{
   b.round=round;const pool=e.skillProfile.skills.filter(s=>names.includes(s.name)).map(skill=>({skill,targets:[0,1,2],friend:index}));
   return extraAChoice(b,index,pool);
 };
 const select=(name,r)=>{
   b.round=r;const s=e.skillProfile.skills.find(s=>s.name===name);
   extraARecordChoice(b,index,s);e.redesignBossState??={records:{}};
   e.redesignBossState.records[name]={round:r};e.redesignBossState.round=r;e.redesignBossState.roundCount=(e.redesignBossState.roundCount??0)+1;
 };
 const resolve=(name,r,performed=true)=>{
   b.round=r;extraAFinishChoice(b,index,e.skillProfile.skills.find(s=>s.name===name),{charge:true,performed});
 };
 return {storage,session,b,e,index,option,select,resolve};
}
const names=o=>o.map(x=>x.skill.name);
test('全12配置を実際の出発・敵の初手と保存再開で確認する',()=>{
 for(const id of extraAReleaseReady){
  const {storage,session}=start(id);
  session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
   assert.ok(e,id);e.str=e.mag=1;b.round=1;b.turn=null;b.pending=null;
   b.queue=[...Array.from({length:e.actionCount},()=>({side:'enemy',i})),{side:'ally',i:0}];
   const seen=[];nextTurn(worldDataForRun(d,run),g,b,{onEnemyAction:(_,name)=>seen.push(name)});
   assert.ok(seen.length&&seen.length<=e.actionCount,id);
   assert.ok(e.skillProfile.skills.every(s=>Number.isFinite(s.mp)),id);
   assert.ok(!e.redesignBossMissingOpening.length,id);
  });
  assert.ok(new GameSession({storage}).run.battle.enemies.some(e=>e.redesignBossPlacement===id),id);
 }
});
test('E007 咆哮失効・同R裂牙一度、準備中は単体基本',()=>{
 const f=fixture('E007');
 assert.ok(!names(f.option(2)).includes('谷砕きの薙ぎ払い'));
 f.select('裂牙',2);assert.ok(!names(f.option(2)).includes('裂牙'));
 f.e.buffs.str=[.22,2];assert.deepEqual(names(f.option(2)),['谷砕きの薙ぎ払い']);
 f.e.redesignCharge={round:3};assert.deepEqual(names(f.option(3)),['巨牙']);
});
test('E008 孤立への移行と攻撃範囲、E011 HP境界と決戦優先',()=>{
 const f=fixture('E008');assert.ok(f.b.enemies.some(e=>e!==f.e));
 assert.ok(!names(f.option(2)).includes('城門の断撃'));
 for(const x of f.b.enemies)if(x!==f.e)x.hp=0;
 assert.deepEqual(names(f.option(2)),['城門の断撃']);
 f.resolve('城門の断撃',3);const o=f.option(3);assert.deepEqual(names(o),['重斬']);assert.equal(o[0].skill.targets,1);
 const n=fixture('E011');n.e.hp=n.e.maxHp*.51;assert.deepEqual(names(n.option(2)),['冥燭の夜']);
 n.e.hp=n.e.maxHp*.5;assert.ok(!names(n.option(2)).includes('冥燭の夜'));
 n.e.hp=n.e.maxHp*.4;assert.deepEqual(names(n.option(2)),['冥燭の夜・決戦']);
 n.resolve('冥燭の夜',3);assert.equal(n.e.redesignBossExtraA.resolvedRound,3);
});
test('E015 解決後の基本・薙ぎ・決戦順',()=>{
 const f=fixture('E015');f.e.hp=f.e.maxHp*.39;f.resolve('岩砕きの大拳',3);
 assert.deepEqual(names(f.option(4)),['岩拳']);f.select('岩拳',4);
 assert.deepEqual(names(f.option(4)),['薙ぎ払い斬撃']);f.select('薙ぎ払い斬撃',4);
 // Actual candidate filtering removes spent charge. The finisher now takes priority.
 assert.deepEqual(names(f.option(4,['岩拳','岩砕きの大拳・決戦'])),['岩砕きの大拳・決戦']);
});
test('E025/E026 暴風前後の基本と解決翌々Rまで薙ぎ払い停止',()=>{
 for(const id of ['E025','E026']){
  const f=fixture(id);assert.deepEqual(names(f.option(2)),['潮翼の切り返し']);f.select('潮翼の切り返し',2);
  assert.deepEqual(names(f.option(2)),['潮翼の暴風']);f.resolve('潮翼の暴風',3);
  assert.deepEqual(names(f.option(4)),['潮翼の切り返し']);f.select('潮翼の切り返し',4);
  assert.ok(!names(f.option(4,['潮翼の切り返し','薙ぎ払い打撃'])).includes('薙ぎ払い打撃'));
  assert.ok(names(f.option(5,['潮翼の切り返し','薙ぎ払い打撃'])).includes('薙ぎ払い打撃'));
 }
});
test('E028/E046 解決成功後だけ守勢、同R終了で消え、火傷反応は停止',()=>{
 for(const id of ['E028','E046']){
  const f=fixture(id),charge=id==='E028'?'沈門の破砕':'灰竜の紅蓮';
  f.resolve(charge,3,false);assert.ok(!names(f.option(4)).includes('守勢'));
  f.resolve(charge,3);assert.deepEqual(names(f.option(4)),['守勢']);
  const skill=f.e.skillProfile.skills.find(s=>s.name==='守勢');assert.equal(skill.mp,0);assert.equal(skill.rate,.1);
  extraAFinishChoice(f.b,f.index,skill,{performed:true});f.e.buffs.def=[.1,1];
  extraAEndRound(f.b);assert.equal(f.e.buffs.def,undefined);
  assert.ok(!names(f.option(5)).includes('守勢'));
  if(id==='E046')assert.equal(extraAReactionAllowed(f.e,'B03'),false);
 }
});
test('E034 R2のみ、解決後全体技を停止し単体決戦を優先',()=>{
 const f=fixture('E034');assert.deepEqual(names(f.option(2)),['海王の大津波']);assert.ok(!names(f.option(3)).includes('海王の大津波'));
 f.resolve('海王の大津波',3);const o=f.option(4);assert.ok(o.filter(x=>x.skill.kind==='attack').every(x=>x.skill.targets!=='all'&&x.skill.targets<=1));
 f.e.hp=f.e.maxHp*.39;assert.deepEqual(names(f.option(4)),['海王の大津波・決戦']);
});
test('E051/E056 実新規操作の時計だけで解放、解決後の翌Rまで薙ぎ払い停止',()=>{
 for(const id of ['E051','E056']){
  const f=fixture(id);assert.deepEqual(names(f.option(2)),['自律核の槍']);f.select('自律核の槍',2);
  assert.deepEqual(names(f.option(2)),['自律王の電磁砲']);f.b.redesignPlayerActions=10;f.select('自律王の電磁砲',2);
  const charge={skill:f.e.skillProfile.skills.find(s=>s.name==='自律王の電磁砲')};
  assert.equal(extraAChargeReady(f.b,f.index,charge),false);f.b.redesignPlayerActions++;assert.equal(extraAChargeReady(f.b,f.index,charge),true);
  f.resolve('自律王の電磁砲',3);assert.ok(!names(f.option(3,['自律核の槍','薙ぎ払い打撃'])).includes('薙ぎ払い打撃'));
  assert.ok(names(f.option(4,['自律核の槍','薙ぎ払い打撃'])).includes('薙ぎ払い打撃'));
 }
});
test('E052 R2予約・準備中単体・解決後55%構え',()=>{
 const f=fixture('E052');f.e.hp=f.e.maxHp*.55;assert.deepEqual(names(f.option(2)),['封門の黒波']);
 f.e.redesignCharge={round:3};const o=f.option(3);assert.deepEqual(names(o),['封門の大刃']);assert.equal(o[0].skill.targets,1);
 delete f.e.redesignCharge;f.resolve('封門の黒波',3);
 assert.ok(names(f.option(4)).includes('決戦の構え'));
});
test('実戦の予約・解決・守勢と保存再開: E028/E046',()=>{
 for(const id of ['E028','E046']){
  const {session,storage}=start(id),expected=id==='E028'?'沈門の破砕':'灰竜の紅蓮';
  session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
   for(const x of b.enemies){x.str=x.mag=1;}
   e.mp=e.maxMp=100;b.round=2;b.turn=null;b.pending=null;
   b.queue=[{side:'enemy',i},{side:'ally',i:0}];
   nextTurn(worldDataForRun(d,run),g,b);
   assert.equal(e.redesignCharge?.skill.name,expected);
  });
  const resumed=new GameSession({storage});resumed.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
   b.round=3;b.queue=[];b.turn=null;b.pending=null;
   nextTurn(worldDataForRun(d,run),g,b);
   assert.equal(e.redesignBossExtraA.resolvedRound,3);
   if(!e.redesignBossExtraA.guardPerformed){b.turn=null;b.queue=[{side:'enemy',i},{side:'ally',i:0}];nextTurn(worldDataForRun(d,run),g,b);}
   assert.equal(e.redesignBossExtraA.guardPerformed,true);
   assert.equal(e.buffs.def?.[0],.1);
   b.turn=null;b.queue=[];nextTurn(worldDataForRun(d,run),g,b);
   assert.notEqual(e.buffs.def?.[0],.1);
  });
 }
});
test('実戦の電磁砲: 新しい英語回答がなければ延期、実回答後に解決して再開',()=>{
 for(const id of ['E051','E056']){
  const {session,storage}=start(id);
  session.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i];
   for(const x of b.enemies){x.str=x.mag=1;}
   e.mp=e.maxMp=100;b.round=2;b.turn=null;b.pending=null;
   b.queue=[{side:'enemy',i},{side:'enemy',i},{side:'ally',i:0}];
   nextTurn(worldDataForRun(d,run),g,b);
   assert.equal(e.redesignCharge?.skill.name,'自律王の電磁砲');
   b.round=3;b.turn=null;b.queue=[];nextTurn(worldDataForRun(d,run),g,b);
   assert.equal(e.redesignCharge?.round,4);assert.equal(e.redesignBossExtraA.resolvedRound,undefined);
  });
  const resumed=new GameSession({storage});resumed.updateRun((run,g)=>{
   const b=run.battle,i=b.enemies.findIndex(e=>e.redesignBossPlacement===id),e=b.enemies[i],live=worldDataForRun(d,run);
   b.turn={side:'ally',i:0};b.pending=null;
   setPending(b,{type:'attack',target:i},{wordId:'test'});resolvePending(live,g,b,true);
   assert.ok(b.redesignPlayerActions>e.redesignBossExtraA.preparedClock);
   b.round=4;b.turn=null;b.queue=[];nextTurn(live,g,b);
   assert.equal(e.redesignBossExtraA.resolvedRound,4);
   assert.equal(e.redesignCharge,undefined);
  });
 }
});
