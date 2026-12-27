import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {startRun,startNextBattle,useIncense,useItemOutsideBattle,afterBattle,flushPendingLoot,travelWorldExit,continueRun,chooseWorldBounty,returnToTown} from '../js/dungeon.js';
import {autoRecover} from '../js/auto-recovery.js';
import {availableIncense,previousIncense} from '../verification/legacy-adventure-v3/expedition-incense.js';

const data=await loadLiveData({adventureV4:false});
const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
class QuotaStorage extends MemoryStorage {
  fail=false;
  setItem(key,value){
    if(this.fail&&key===SAVE_KEY)throw Error('QuotaExceededError');
    super.setItem(key,value);
  }
}
function fixture({departure=true,seed=48312,dungeon=node,prepare=()=>{}}={}){
  const storage=new QuotaStorage(),now=()=>123456789,session=new GameSession({storage,now});
  const game=createNewGame(data,defaultPartySpecs(data));
  Object.assign(game.items,{element_guard_g1:2,offense_g1:2,potion:8,ether:8});
  prepare(game);
  assert(session.startNew(game));
  if(departure)startRun(data,session,{dungeonId:dungeon.id,stoneId:'00',seed,quizState:{}});
  return {session,storage,now};
}
function rollback({session,storage},operation){
  const before=structuredClone(session.state),raw=storage.getItem(SAVE_KEY);
  storage.fail=true;
  try{
    assert.throws(operation,/保存できなかった/);
    assert.deepEqual(session.state,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }finally{storage.fail=false;}
}
function complete(session){
  session.run.battle.enemies.forEach(e=>{e.hp=0;});
  session.run.battle.result='win';
  afterBattle(data,session);
  flushPendingLoot(data,session);
}
function clear(session){
  let guard=30;
  while(session.run.state==='ready'&&guard--){
    startNextBattle(data,session);
    if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
    complete(session);
  }
  assert.equal(session.run.state,'cleared');
}

test('途中のお香は保存失敗で未消費・効果未発生、再試行と再読込で1個だけ消費',()=>{
  const f=fixture(),{session:s,storage}=f;
  const burn=()=>useIncense(data,s,'element_guard_g1','fire','combat');
  rollback(f,burn);
  assert.match(burn(),/焚いた/);
  assert.equal(s.game.items.element_guard_g1,1);
  const resumed=new GameSession({storage});
  assert.equal(resumed.game.items.element_guard_g1,1);
  assert.equal(resumed.run.incense.combat.key,'eres:fire');
  assert.equal(resumed.run.incense.combat.battles,3);
  // Failed replacement must preserve both the previous effect and the new item.
  const replace=()=>useIncense(data,s,'offense_g1','physical','combat');
  rollback(f,replace);
  replace();
  assert.equal(s.game.items.offense_g1,1);
  assert.equal(s.run.incense.combat.key,'odmg:physical');
});

test('手動回復とおまかせ回復（道具あり・なし）は所持数・HP・MPをまとめて確定',()=>{
  const f=fixture(),{session:s,storage}=f;
  s.updateRun((_,g)=>{g.party[0].hp=1;g.party[1].hp=1;g.party[1].mp=0;});
  const manual=()=>s.update(g=>useItemOutsideBattle(data,g,'potion',0));
  rollback(f,manual);
  manual();
  assert.equal(s.game.items.potion,7);
  assert(s.game.party[0].hp>1);
  for(const useItems of [false,true]){
    s.updateRun((_,g)=>{g.party[1].hp=1;g.party[1].mp=0;});
    const heal=()=>s.updateRun((_,g)=>autoRecover(data,g,{useItems}));
    rollback(f,heal);
    const inventory=structuredClone(s.game.items);
    const report=heal();
    if(!useItems)assert.deepEqual(s.game.items,inventory);
    else assert(report.steps.length>0);
    const reloaded=new GameSession({storage});
    assert.deepEqual(reloaded.game.items,s.game.items);
    assert.deepEqual(reloaded.game.party.map(m=>[m.hp,m.mp]),s.game.party.map(m=>[m.hp,m.mp]));
  }
});

test('敵の編成・希少種・観測と乱数の確定は保存失敗後の再試行でも同一',()=>{
  const f=fixture(),{session:s,storage,now}=f;
  const controlStorage=new MemoryStorage();
  controlStorage.setItem(SAVE_KEY,storage.getItem(SAVE_KEY));
  const control=new GameSession({storage:controlStorage,now});
  rollback(f,()=>startNextBattle(data,s));
  startNextBattle(data,s);
  startNextBattle(data,control);
  assert.deepEqual(s.state,control.state);
  assert.equal(storage.getItem(SAVE_KEY),controlStorage.getItem(SAVE_KEY));
  assert.throws(()=>startNextBattle(data,s),/今は戦闘を始められない/);
});

test('踏破後の連続遠征を拒否し、帰還・保留戦利品の整理は保存失敗で進まず、再試行は一度だけ',()=>{
  const f=fixture(),{session:s,storage}=f;
  clear(s);
  const visit=s.run.worldVisit,move=()=>travelWorldExit(data,s,'forward',visit);
  assert.throws(move,/踏破後は町へ帰還/);
  assert.equal(s.run.worldVisit,visit);
  const found=structuredClone(s.game.worldJourney.seen);
  rollback(f,()=>returnToTown(data,s));
  returnToTown(data,s);
  assert.deepEqual(s.game.worldJourney.seen,found);
  startRun(data,s,{dungeonId:data.worldRoutes.nodes.find(n=>n.key==='08').id,stoneId:'00',seed:123});
  const id='enchant_powder',before=s.run.backpack.materials[id]??0;
  s.updateRun(r=>{r.state='loot';r.afterLoot='ready';r.pendingLoot=[{type:'material',id,count:3}];});
  rollback(f,()=>flushPendingLoot(data,s));flushPendingLoot(data,s);flushPendingLoot(data,s);
  assert.equal(s.run.backpack.materials[id],before+3);
  assert.equal(new GameSession({storage}).run.backpack.materials[id],before+3);
});

test('旧休息地点は移行せず、保存済みHP・戦利品の変更も自動保存もしない',()=>{
  const {session:s,storage}=fixture();
  s.updateRun((r,g)=>{r.lateRestVersion=1;r.state='loot';r.afterLoot='return_point';r.pendingLoot=[{type:'material',id:'enchant_powder',count:3}];g.party[0].hp=41;});
  const raw=storage.getItem(SAVE_KEY),before=structuredClone(s.state);
  assert.throws(()=>normalizeSessionGame(data,s),/休息のある旧遠征/);
  assert.equal(s.save(),false);assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
});

test('古いタブ・途中例外は遠征データを書き換えない',()=>{
  const {session:s,storage}=fixture();
  const stale=new GameSession({storage});
  useIncense(data,s,'element_guard_g1','fire','combat');
  const before=structuredClone(stale.state),raw=storage.getItem(SAVE_KEY);
  assert.throws(()=>useIncense(data,stale,'offense_g1','physical','combat2'),/別の画面/);
  assert.deepEqual(stale.state,before);
  assert.equal(storage.getItem(SAVE_KEY),raw);
  const latest=structuredClone(s.state);
  assert.throws(()=>s.updateRun((r,g)=>{g.gold=0;r.rng=0;throw Error('途中例外');}),/途中例外/);
  assert.deepEqual(s.state,latest);
  assert.equal(storage.getItem(SAVE_KEY),raw);
});

test('旧耐性2枠・探索設定は現在の枠に変換しない',()=>{
  const {session:s,storage}=fixture({departure:false,prepare:g=>{
    Object.assign(g.items,{eres_fire_1:1,sres_dot_1:1,search_1:1});
    g.worldJourney.lastDeparture={dungeonId:node.id,resistance:{element:'eres_fire_1',status:'sres_dot_1'}};
  }});
  const raw=storage.getItem(SAVE_KEY),before=structuredClone(s.state);
  assert.throws(()=>normalizeSessionGame(data,s),/廃止された道具・お香/);
  assert.deepEqual(previousIncense(s.game.worldJourney.lastDeparture),{});
  assert.equal(s.save(),false);assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
});

test('現行の共通3枠だけを再読込・在庫と★帯の制約も維持',()=>{
  const plan={combat:{id:'element_guard_g1',target:'ice'},combat2:{id:'status_guard_g1',target:'行動を封じる'},combat3:{id:'offense_g1',target:'magic'}};
  const {session:s,storage}=fixture({departure:false,prepare:g=>{
    g.items.status_guard_g1=1;g.worldJourney.lastDeparture={dungeonId:node.id,slots:plan};
  }});
  normalizeSessionGame(data,s);assert.ok(s.save());
  const reloaded=new GameSession({storage});
  assert.deepEqual(previousIncense(reloaded.game.worldJourney.lastDeparture),plan);
  assert.deepEqual(availableIncense(data,reloaded.game,node,plan),plan);
  assert.deepEqual(availableIncense(data,{...s.game,items:{status_guard_g1:1}},node,plan),{combat2:plan.combat2});
  assert.deepEqual(availableIncense(data,s.game,{...node,rank:12},plan),{});
});

test('開始済み現行v5の効果・前回設定・入場時の写しは遠征中も変更しない',()=>{
  const {session:s,storage}=fixture();
  useIncense(data,s,'element_guard_g1','fire','combat');
  const resumed=new GameSession({storage}),before=structuredClone(resumed.run.incense),last=structuredClone(resumed.game.worldJourney.lastDeparture),snapshot=structuredClone(resumed.run.snapshot);
  normalizeSessionGame(data,resumed);
  assert.deepEqual(resumed.run.incense,before);
  assert.deepEqual(resumed.game.worldJourney.lastDeparture,last);
  assert.equal(resumed.game.items.element_guard_g1,1);
  assert.deepEqual(resumed.run.snapshot.worldJourney,snapshot.worldJourney);
  clear(resumed);returnToTown(data,resumed);normalizeSessionGame(data,resumed);
  assert.equal(resumed.game.items.element_guard_g1,1);
});

test('賞金首の提示と挑戦・見送りは乱数・選択・戦闘開始を一括確定',()=>{
  for(const choice of ['challenge','skip']){
    const f=fixture({seed:1980}),{session:s,storage,now}=f;
    assert(s.run.bounty?.optional);
    while(s.run.floor<s.run.bounty.floor){
      startNextBattle(data,s);
      complete(s);
    }
    rollback(f,()=>startNextBattle(data,s));
    assert.equal(startNextBattle(data,s),null);
    assert.equal(s.run.state,'bounty_choice');
    const instance=s.run.bountyEncounter.instanceId;
    const controlStorage=new MemoryStorage();
    controlStorage.setItem(SAVE_KEY,storage.getItem(SAVE_KEY));
    const control=new GameSession({storage:controlStorage,now});
    const select=()=>chooseWorldBounty(data,s,choice,instance);
    rollback(f,select);
    select();
    chooseWorldBounty(data,control,choice,instance);
    assert.equal(storage.getItem(SAVE_KEY),controlStorage.getItem(SAVE_KEY));
    assert(s.run.battle);
    assert.throws(select,/賞金首を選べません/);
  }
});
