import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { battleRewards, createBattle, makeEnemy } from '../js/battle.js';
import { fixedBattleRewards } from '../js/monster-rewards.js';
import { startRun, startNextBattle, afterBattle, resolveLoot } from '../js/dungeon.js';
import { levelCap, xpToNext } from '../js/character.js';
import { levelBasedEnemyXp } from '../js/expedition-experience.js';

const data=await loadLiveData();
const legacy={...data,balance:{...data.balance,rewards:{...data.balance.rewards,level_based_xp:undefined}}};
const expectedRates=[[3.2,3.2],[4.6,4.6],[4.6,4.6],[11,5.5],[3.7,3.7],[5.8,5.8],[4.8,2.8]];
const party=()=>createNewGame(data,defaultPartySpecs(data));
function normalAt(node){
 const id=node.habitat.find(({id})=>{const m=data.monsters.get(id);return m&&!m.isBoss&&m.role!=='bounty'&&fixedBattleRewards(data,[{monsterId:id}],node.id)?.[0];}).id;
 return makeEnemy(data,id,{dungeonId:node.id});
}
function rewardFixture(node,enemies,levels=[1,1,1,1,1,1]){
 const g=party();
 g.party.forEach((m,i)=>{m.lv=levels[i];m.equip={};m.loadout=null;});
 const b=createBattle(data,g,{enemies,seed:12});
 const base=fixedBattleRewards(data,b.enemies,node.id);
 assert.ok(base?.every(Boolean));
 return {g,b,raw:base.reduce((sum,r)=>sum+r.exp,0),ap:base.reduce((sum,r)=>sum+r.ap,0)};
}

test('公開経験値曲線は序盤の必要XPを維持しLv50〜119を平滑化する',()=>{
 let total=0;
 for(let lv=1;lv<levelCap(data);lv++){
  const count=lv<=10?lv+5:15+Math.floor((lv-11)/20);
  if(lv<10)assert.equal(xpToNext(data,lv),(10+2*lv)*count);
  if(lv>=50)assert.ok(xpToNext(data,lv)>=xpToNext(data,lv-1)&&xpToNext(data,lv)-xpToNext(data,lv-1)<=70);
  if(lv<10)total+=count;
 }
 assert.equal(total,90);
 assert.deepEqual([10,20,30,40,50].map(start=>Array.from({length:10},(_,i)=>xpToNext(data,start+i)).reduce((a,b)=>a+b,0)),
  [7020,11870,14885,17691,
   21872]);
 assert.equal(xpToNext(data,49),1927);
 assert.equal(xpToNext(data,59),2400);
 assert.equal(xpToNext(data,60),2440);
 assert.equal(xpToNext(data,119),4960);
});

test('旧遠征の★1–7の通常戦/正式ボス戦倍率を固定',()=>{
 assert.deepEqual(Object.values(data.balance.rewards.dungeon_xp_multipliers).map(r=>[r.normal,r.boss]),expectedRates);
 for(let star=1;star<=7;star++){
  const node=data.worldRoutes.nodes.find(n=>n.rank===star);
  const f=rewardFixture(node,[normalAt(node)]);
  const r=battleRewards(legacy,f.g,f.b,{dungeonId:node.id});
  assert.ok(r.xp.every(x=>x===Math.round(f.raw*expectedRates[star-1][0])),`★${star}`);
  assert.ok(r.ap.every(x=>x===f.ap));
 }
});

for(const id of ['map3_ocean_palace','map5_sector_zero']){
 test(`${id}: 正式ボス戦全体のXPのみ低い倍率、中ボス風のフラグ/賞金首は通常倍率`,()=>{
  const node=data.worldRoutes.nodes.find(n=>n.id===id), [ordinary,boss]=expectedRates[node.rank-1];
  const escort=normalAt(node);
  const leader=makeEnemy(data,node.bossId,{dungeonId:id,boss:true});
  for(const [group,rate] of [
   [[leader,escort],boss],
   [[{...escort,boss:true},escort],ordinary],
   [[{...leader,bounty:true},escort],ordinary],
   [[{...leader,boss:false},escort],ordinary]
  ]){
   const f=rewardFixture(node,group);
   const r=battleRewards(legacy,f.g,f.b,{dungeonId:id});
   assert.ok(r.xp.every(x=>x===Math.round(f.raw*rate)));
   assert.ok(r.ap.every(x=>x===f.ap));
   assert.deepEqual(battleRewards(data,f.g,f.b,{dungeonId:id}).ap,f.g.party.map(()=>36));
  }
 });
}

test('個別敵Lv・ダンジョン適正上限の減衰を乗算し、戦闘不能者にXPは残りAPは付かない',()=>{
 const node=data.worldRoutes.nodes.find(n=>n.id==='map5_sector_zero');
 const boss=makeEnemy(data,node.bossId,{dungeonId:node.id,boss:true});
 const f=rewardFixture(node,[{...boss,lv:70}],[70,71,72,73,74,75]);
 f.g.party[0].hp=0;
 const r=battleRewards(legacy,f.g,f.b,{dungeonId:node.id});
 assert.deepEqual(r.xp,[1,.5,.75*.25,.5*.1,0,0].map(rate=>Math.round(f.raw*2.8*rate)));
 assert.equal(r.ap[0],0);assert.ok(r.ap.slice(1).every(x=>x===f.ap));
 assert.deepEqual(battleRewards(data,f.g,f.b),battleRewards(legacy,f.g,f.b));
 assert.deepEqual(battleRewards(data,f.g,f.b,{dungeonId:'unknown'}),battleRewards(legacy,f.g,f.b,{dungeonId:'unknown'}));
});

test('新遠征のLv差、同種の実際のLv、種別差と賞金首の取り巻き',()=>{
 const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
 const normal=makeEnemy(data,'slime',{dungeonId:node.id});
 const slime={...normal,lv:5};
 const f=rewardFixture(node,[slime],[3,5,6,7,8,10]);
 const xp=(enemies,id=node.id)=>battleRewards(data,f.g,{...f.b,enemies},{dungeonId:id,campaignXpBalance:false}).xp;
 assert.deepEqual(xp([slime]),[25,20,20,15,10,0]);
 assert.deepEqual(xp([{...slime,lv:7}]),[36,30,27,24,24,12]);
 assert.ok(xp([{...slime,monsterId:'map1_carabus'}])[1]>xp([slime])[1]);
 assert.equal(xp([{...slime,bounty:true,eliteId:'elite',boss:true},slime])[1],80);
});

test('★1は対象敵だけ上乗せし、旧遠征ではC案の倍率で精算する',()=>{
 const samples=[
  ['map1_grassland','slime',4,1], ['map1_grassland','slime',5,1.85],
  ['map1_grassland','slime',7,1.85], ['map1_grassland','slime',8,1],
  ['map1_highway','map1_highway_fang_goblin',8,1.5], ['map1_well','map1_well_keeper',7,1],
  ['map1_old_road','map1_old_road_knight',10,1.65],
 ];
 for(const [dungeonId,id,lv,mult] of samples){
  const enemy={...makeEnemy(data,id,{dungeonId}),lv};
  const old=levelBasedEnemyXp(data,enemy,dungeonId,{campaignBalance:false});
  assert.equal(levelBasedEnemyXp(data,enemy,dungeonId),old*mult,id);
 }
});

test('★2の中ボスと最終ボスは別々に初回精算し、全滅・再読込をまたいで再戦倍率を使う',()=>{
 const dungeonId='map2_old_catacombs';
 const node=data.worldRoutes.nodes.find(n=>n.id===dungeonId);
 const bosses=Object.entries(node.fixedBattles).map(([floor,encounter])=>({floor:+floor,id:encounter.boss}));
 assert.equal(bosses.length,2);
 const storage=new MemoryStorage();
 let session=new GameSession({storage});
 session.startNew(party());
 function depart(){
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  assert.equal(session.run.campaignXpBalance,true);
  session.updateRun((run,game)=>{
   run.dungeonId=dungeonId;
   run.route=structuredClone(data.dungeonFloors.filter(r=>r.dungeonId===dungeonId));
   delete run.bounty;
   for(const member of game.party){member.lv=16;member.xp=0;}
  });
 }
 function start(boss){
  session.updateRun(run=>{run.floor=boss.floor;run.battleIndex=0;run.state='ready';});
  const battle=startNextBattle(data,session);
  assert.ok(battle.enemies.some(e=>e.monsterId===boss.id&&e.boss));
  return battle;
 }
 function win(){
  session.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
  session=new GameSession({storage});
  const report=afterBattle(data,session);
  session=new GameSession({storage});
  while(session.run.state==='loot')resolveLoot(data,session,null);
  return report.growth[0];
 }
 depart();
 let b=start(bosses[0]);
 const first=battleRewards(data,session.game,b,{dungeonId,campaignXpBalance:false});
 assert.equal(win().xp,first.xp[0]);
 assert.deepEqual(session.game.catalog.expeditionBossXpWins[dungeonId],[bosses[0].id]);
 b=start(bosses[1]);
 assert.deepEqual(battleRewards(data,session.game,b,{dungeonId}),battleRewards(data,session.game,b,{dungeonId,campaignXpBalance:false}));
 session.updateRun((run,game)=>{game.party.forEach(m=>m.hp=0);run.battle.result='lose';});
 afterBattle(data,session);
 session=new GameSession({storage});
 assert.deepEqual(session.game.catalog.expeditionBossXpWins[dungeonId],[bosses[0].id]);
 depart();
 b=start(bosses[0]);
 const replay=battleRewards(data,session.game,b,{dungeonId});
 const midboss=b.enemies.find(e=>e.monsterId===bosses[0].id);
 assert.equal(levelBasedEnemyXp(data,midboss,dungeonId,{game:session.game}),levelBasedEnemyXp(data,midboss,dungeonId)*.75);
 assert.ok(replay.xp[0]<battleRewards(data,session.game,b,{dungeonId,campaignXpBalance:false}).xp[0]);
 assert.deepEqual(win(),{xp:replay.xp[0],ap:replay.ap[0],levels:0});
 b=start(bosses[1]);
 const last=battleRewards(data,session.game,b,{dungeonId,campaignXpBalance:false});
 assert.equal(win().xp,last.xp[0]);
 assert.deepEqual(session.game.catalog.expeditionBossXpWins[dungeonId],bosses.map(row=>row.id));
 const older=party(); older.cleared={[dungeonId]:1};
 const boss=b.enemies.find(e=>e.monsterId===bosses[1].id);
 assert.equal(levelBasedEnemyXp(data,boss,dungeonId,{game:older}),levelBasedEnemyXp(data,boss,dungeonId)*.65);
});

test('実際の勝利精算でXPとAPを更新し、戦利品・所持金は同一、セーブ再開で二重払いしない',()=>{
 function play(d){
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(party()); startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(d,session);
  session.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
  const resumed=new GameSession({storage});
  const report=afterBattle(d,resumed);
  const saved=new GameSession({storage});
  assert.deepEqual(saved.game.party,resumed.game.party);assert.equal(saved.run.battle,null);
  assert.throws(()=>afterBattle(d,saved),/戦闘はまだ終わっていません/);
  return {report,game:resumed.game,run:resumed.run};
 }
 const a=play(data),b=play(legacy);
 assert.ok(a.report.growth.every((row,i)=>row.xp<b.report.growth[i].xp&&row.ap===12));
 assert.ok(a.game.party.every(member=>member.lv===1));
 assert.deepEqual(a.report.loot,b.report.loot);
 assert.equal(a.game.gold,b.game.gold);
 assert.deepEqual(a.run.backpack,b.run.backpack);
});
