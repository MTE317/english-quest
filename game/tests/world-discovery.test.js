import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession,BattleSettlementSaveError} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js';
import {MemoryStorage,seededRng} from './helpers.js';
import {worldEntries,worldGraph,worldNode} from '../js/world-journey.js';
import {discoverAfterClear,discoveryCandidates,discoveryStatus} from '../js/world-discovery.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown,travelWorldExit,enterWorldFrontier,surveyWorldExit} from '../js/dungeon.js';
import {maxHp,maxMp} from '../js/character.js';

const data=await loadLiveData();
const nodes=data.worldRoutes.nodes, byKey=new Map(nodes.map(n=>[n.key,n]));
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const origin=data.worldRoutes.startStone;
const minimal=()=>({cleared:{},worldJourney:{stones:[origin],seen:['01'],exits:[],visited:[],paths:[]}});
function modelClear(g,key,draw=()=>0,bossDefeated=true){
  const n=byKey.get(key);
  assert(g.worldJourney.seen.includes(key),key);
  g.cleared[n.id]=(g.cleared[n.id]??0)+1;
  const r={dungeonId:n.id,worldDiscoveryVersion:1,cleared:true,state:'cleared',bossDefeated};
  discoverAfterClear(data,g,r,draw);
  return r;
}
function enter(s,key,seed=48312){
  const n=byKey.get(key),stone=data.worldRoutes.stones.find(st=>st.region===(n.region??1));
  startRun(data,s,{dungeonId:n.id,worldStoneId:stone.id,stoneId:'00',seed,quizState:{}});
}
function next(s){
  startNextBattle(data,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
}
function win(s){
  s.run.battle.enemies.forEach(e=>{e.hp=0;});s.run.battle.result='win';
  afterBattle(data,s);flushPendingLoot(data,s);
}
function clear(s){
  while(s.run.state==='ready'){next(s);win(s);}
  assert.equal(s.run.state,'cleared');
}
test('公開123地点の分類と既存159接続（地域ゲート32件・30種類）、地域別確率を維持',()=>{
  assert.equal(nodes.length,123);
  const counts=Object.values(data.worldDiscovery.kindByKey).reduce((a,k)=>(a[k]=(a[k]??0)+1,a),{});
  assert.deepEqual(counts,{main:95,sub:13,hidden:15});
  const edges=nodes.flatMap(n=>n.exits.map(e=>[n,e]));
  assert.equal(edges.length,159);
  assert.equal(new Set(edges.map(([n,e])=>n.key+':'+e.to)).size,159);
  const gates=edges.filter(([,e])=>e.to.startsWith('map_stone_'));
  assert.equal(gates.length,32);
  assert.equal(new Set(gates.map(([n,e])=>(n.region??1)+':'+e.to)).size,30);
  assert.deepEqual(data.worldDiscovery.mainByRegion,[100,90,90,80,80,80,80,70,70,70,70,70,60,60,60,60,50,50,50,50]);
  assert.equal(data.worldDiscovery.sub,40);assert.equal(data.worldDiscovery.hidden,25);
  for(const n of nodes)for(const c of discoveryCandidates(data,{worldJourney:{seen:[],stones:[]},cleared:{}},n,{bossDefeated:true})){
    assert.ok(Number.isFinite(c.rate)&&c.rate>0&&c.rate<=100,n.id);
  }
});
test('MAP1は3本同時発見、元以外では抽選せず、発見済みは二度と抽選しない',()=>{
  const g=minimal(),r=modelClear(g,'01',()=>{throw Error('100%に乱数は不要');});
  assert.deepEqual(new Set(r.worldDiscoveries.map(x=>x.key)),new Set(['02','08','13']));
  assert.equal(g.worldJourney.seen.length,4);
  discoverAfterClear(data,g,r,()=>{throw Error('二重精算');});
  assert.equal(r.worldDiscoveries.length,3);
  assert.deepEqual(modelClear(g,'01',()=>{throw Error('発見済み');}).worldDiscoveries,[]);
  assert.equal(discoveryStatus(data,g,byKey.get('01')),'探索完了');
  // ★1の井戸はメインとゲートを確定、サブだけ確率。
  const next=modelClear(g,'02',()=>.99);
  assert.ok(next.worldDiscoveries.some(x=>x.stoneId==='map_stone_5'));
  assert.ok(next.worldDiscoveries.some(x=>x.key==='04'));
  assert.ok(!g.worldJourney.seen.includes('03'));
  modelClear(g,'08',()=>0); // 井戸とは別の接続元
  assert.ok(!g.worldJourney.seen.includes('03'));
  modelClear(g,'02',()=>.39);
  assert.ok(g.worldJourney.seen.includes('03'));
});
test('MAP17の50%は独立判定、メインのみ失敗ごとに+10pt、6回目確定',()=>{
  const g=minimal();g.worldJourney.stones.push('map_stone_17');g.worldJourney.seen.push('106');
  for(let i=0;i<5;i++){
    assert.deepEqual(modelClear(g,'106',()=>.99).worldDiscoveries,[]);
    assert.equal(g.worldJourney.discoveryMisses['106:107'],i+1);
    assert.equal(g.worldJourney.discoveryMisses['106:108'],i+1);
    assert.equal(g.worldJourney.discoveryMisses['106:109'],undefined);
    assert.equal(discoveryCandidates(data,g,byKey.get('106'),{bossDefeated:true}).find(c=>c.target?.key==='107').rate,60+i*10);
  }
  const r=modelClear(g,'106',()=>.99);
  assert.deepEqual(new Set(r.worldDiscoveries.map(x=>x.key)),new Set(['107','108']));
  assert.deepEqual(g.worldJourney.discoveryMisses,{});
  assert.equal(discoveryStatus(data,g,byKey.get('106')),'未発見の道あり');
  assert.equal(discoveryCandidates(data,g,byKey.get('106'),{bossDefeated:true})[0].rate,25);
  modelClear(g,'106',()=>0);assert.ok(g.worldJourney.seen.includes('109'));
});
test('ダンジョン探索+30ptは該当遠征の条件達成済みの接続だけに適用し、メイン救済と加算する',()=>{
  const g=minimal();g.worldJourney.stones.push('map_stone_17');g.worldJourney.seen.push('106');
  const n=byKey.get('106');
  modelClear(g,'106',()=>.99);
  const r={dungeonId:n.id,worldDiscoveryVersion:1,cleared:true,state:'cleared',bossDefeated:true,
    affixDesignVersion:4,adventureSiteV4:n.id,adventureEffectsV4:[{key:'discovery'}]};
  const draws=[.89,.90,.54];
  discoverAfterClear(data,g,r,()=>draws.shift());
  assert.deepEqual(new Set(r.worldDiscoveries.map(x=>x.key)),new Set(['107','109']));
  assert.equal(g.worldJourney.discoveryMisses['106:108'],2);
  const before=structuredClone(g);discoverAfterClear(data,g,r,()=>{throw Error('二重精算');});assert.deepEqual(g,before);
  const next={...r,adventureSiteV4:'elsewhere'};delete next.worldDiscoveries;
  discoverAfterClear(data,g,next,()=>.75);assert.deepEqual(next.worldDiscoveries,[]);
  assert.equal(g.worldJourney.discoveryMisses['106:108'],3);
});
test('特殊★差のサブ・隠しは別地点の踏破で自動解放せず元地点を再踏破。最終ボス条件も維持',()=>{
  const g=minimal();
  modelClear(g,'01');modelClear(g,'08');
  assert.ok(!g.worldJourney.seen.includes('15'));
  g.worldJourney.seen.push('38');modelClear(g,'38');
  assert.ok(!g.worldJourney.seen.includes('15'));
  assert.ok(modelClear(g,'08',()=>{throw Error('条件成立後は確定');}).worldDiscoveries.some(x=>x.key==='15'));
  const other=minimal();other.worldJourney.seen.push('04');
  modelClear(other,'04',()=>0,false);
  assert.ok(!other.worldJourney.stones.includes('map_stone_2'));
  modelClear(other,'04',()=>0,true);
  assert.ok(other.worldJourney.stones.includes('map_stone_2'));
  assert.ok(other.worldJourney.seen.includes('10'));
});
test('全20地域123地点は既存接続だけで到達できる（確率・特殊条件を使った100シード）',()=>{
  for(let seed=1;seed<=100;seed++){
    const g=minimal(),rng=seededRng(seed),main=new Set(nodes.filter(n=>data.worldDiscovery.kindByKey[n.key]==='main').map(n=>n.key));
    let attempts=0;
    while(Object.keys(g.cleared).length<nodes.length&&attempts++<1000){
      const available=nodes.filter(n=>g.worldJourney.seen.includes(n.key));
      const next=available.filter(n=>!g.cleared[n.id]).sort((a,b)=>a.rank-b.rank)[0]
        ??available.filter(n=>discoveryCandidates(data,g,n,{bossDefeated:true}).some(c=>c.conditions))
          .sort((a,b)=>Number(main.has(b.key))-Number(main.has(a.key))||a.battles-b.battles)[0];
      assert.ok(next,`seed ${seed}`);
      modelClear(g,next.key,rng);
    }
    assert.equal(g.worldJourney.stones.length,20,seed);
    assert.equal(g.worldJourney.seen.length,123,seed);
    assert.equal(Object.keys(g.cleared).length,123,seed);
    assert.ok([...main].every(k=>g.cleared[byKey.get(k).id]));
  }
});
class Quota extends MemoryStorage{
  fail=false;
  setItem(key,value){if(this.fail&&key===SAVE_KEY)throw Error('QuotaExceededError');super.setItem(key,value);}
}
test('最終戦でのみ発見し、保存失敗と再開で結果・報酬は一度だけ確定、帰還後すぐ未入場地点へ出発',()=>{
  const storage=new Quota();let s=new GameSession({storage,now:()=>123});
  s.startNew(fresh());
  assert.deepEqual(worldEntries(data,s.game).map(n=>n.key),['01']);
  assert.throws(()=>enter(s,'02'),/出発できる入口/);
  enter(s,'01');
  while(s.run.floor<byKey.get('01').battles){next(s);win(s);assert.deepEqual(s.game.worldJourney.seen,['01']);}
  next(s);s.run.battle.enemies.forEach(e=>{e.hp=0;});s.run.battle.result='win';s.save();
  const before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  storage.fail=true;assert.throws(()=>afterBattle(data,s),BattleSettlementSaveError);
  assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  storage.fail=false;s=new GameSession({storage,now:()=>123});
  normalizeSessionGame(data,s);afterBattle(data,s);flushPendingLoot(data,s);
  assert.equal(s.run.worldDiscoveries.length,3);
  assert.deepEqual(new Set(s.game.worldJourney.exits),new Set(['01:02','01:08','01:13']));
  assert.equal(s.game.cleared[byKey.get('01').id],1);
  const persisted=structuredClone(s.state);s=new GameSession({storage,now:()=>123});
  assert.deepEqual(s.state,persisted);assert.throws(()=>afterBattle(data,s),/まだ終わっていません/);
  for(const move of [()=>travelWorldExit(data,s,'left',s.run.worldVisit),()=>surveyWorldExit(data,s,'left',s.run.worldVisit),()=>enterWorldFrontier(data,s,'map1_well',s.run.worldVisit)])
    assert.throws(move,/踏破後は町へ帰還/);
  assert.equal(s.run.dungeonId,byKey.get('01').id);
  const graph=worldGraph(data,s.game);
  assert.equal(graph.nodes.length,4);assert.ok(graph.nodes.every(n=>!n.unknown));
  const feather=s.game.items.return_feather;returnToTown(data,s);
  assert.equal(s.run,null);assert.equal(s.game.items.return_feather,feather);
  assert.ok(s.game.party.every(m=>m.hp===maxHp(data,m)&&m.mp===maxMp(data,m)));
  assert.throws(()=>returnToTown(data,s),/遠征中ではありません/);
  assert.ok(!s.game.worldJourney.visited.includes('02'));
  enter(s,'02');clear(s);
  assert.ok(s.game.worldJourney.stones.includes('map_stone_5'));
  assert.ok(s.run.worldDiscoveries.some(x=>x.stoneId==='map_stone_5'));
  returnToTown(data,s);
  assert.ok(worldEntries(data,s.game,'map_stone_5').some(n=>n.key==='37'));
  enter(s,'37');assert.equal(s.run.worldVisit,1);
});
test('逃走・途中の羽帰還・全滅では新規発見なし',()=>{
  for(const mode of ['fled','feather','lose']){
    const s=new GameSession({storage:new MemoryStorage()});s.startNew(fresh());enter(s,'01');next(s);
    if(mode==='fled'){s.run.battle.result='fled';afterBattle(data,s);assert.equal(s.run.state,'ready');}
    else if(mode==='feather'){win(s);returnToTown(data,s,'return_feather');}
    else {s.game.party.forEach(m=>{m.hp=0;});s.run.battle.result='lose';afterBattle(data,s);}
    assert.deepEqual(s.game.worldJourney.seen,['01']);
    assert.equal(s.game.cleared?.[byKey.get('01').id],undefined);
  }
});
