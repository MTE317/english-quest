import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {battleRewards,createBattle,makeEnemy} from '../js/battle.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle} from '../js/dungeon.js';
import {collectionExpeditionXpRate,recordExpeditionBossXpWins} from '../js/expedition-experience.js';
import {xpToNext,maxHp,maxMp} from '../js/character.js';

const data=await loadPublicGameData();
const rates=[1,1,1,1.27,.95,1,1.08,.98,1.06,1.01,1.49,.95];
const newGame=()=>createNewGame(data,defaultPartySpecs(data));
const alteredRates=values=>({...data,balance:{...data.balance,rewards:{...data.balance.rewards,level_based_xp:{
  ...data.balance.rewards.level_based_xp,collection_xp_star_rates:values}}}});
const unscaled=alteredRates(Array(12).fill(1));

test('123地点のD案★補正は現行の経験値にのみ丸めて適用し、APは同一',()=>{
  assert.deepEqual(data.balance.rewards.level_based_xp.collection_xp_star_rates,rates);
  assert.equal(data.worldRoutes.nodes.length,123);
  for(const site of data.worldRoutes.nodes){
    const g=newGame();
    const normal=site.habitat.find(h=>!data.monsters.get(h.id)?.isBoss&&data.monsters.get(h.id)?.role!=='bounty');
    assert.ok(normal,site.id);
    const first=makeEnemy(data,normal.id,{dungeonId:site.id});
    // Different recipient levels include an overlevel zero-XP boundary.
    for(const [i,m] of g.party.entries())m.lv=Math.max(1,Math.min(120,first.lv+i-2));
    const enemies=[first];
    if(site.bossId)enemies.push(makeEnemy(data,site.bossId,{dungeonId:site.id,boss:true}));
    if(site.bounties?.length)enemies.push({...makeEnemy(data,site.bounties[0].id,{dungeonId:site.id}),bounty:true,boss:false});
    const b=createBattle(data,g,{enemies,seed:117});
    g.party[0].hp=0;
    assert.equal(collectionExpeditionXpRate(data,site.id),rates[site.rank-1]);
    for(const replay of [false,true]){
      if(replay)recordExpeditionBossXpWins(data,g,site.id,b.enemies);
      const old=battleRewards(unscaled,g,b,{dungeonId:site.id});
      const now=battleRewards(data,g,b,{dungeonId:site.id});
      assert.deepEqual(now.xp,old.xp.map(x=>Math.round(x*rates[site.rank-1])),site.id);
      assert.deepEqual(now.ap,old.ap,site.id);
      assert.equal(now.ap[0],0);
      assert.deepEqual(battleRewards(data,g,b,{dungeonId:site.id,collectionXpRate:1}),old);
    }
    assert.deepEqual(battleRewards(data,g,b,{dungeonId:site.id,levelBasedXp:false}),
      battleRewards(unscaled,g,b,{dungeonId:site.id,levelBasedXp:false}));
    assert.deepEqual(battleRewards(data,g,b),battleRewards(unscaled,g,b));
  }
});

function depart(rank, activeData=data){
  const node=data.worldRoutes.nodes.find(n=>n.rank===rank);
  const stone=data.worldRoutes.stones.find(st=>st.region===(node.region??1));
  const game=newGame();
  game.worldJourney.stones=[...new Set([...game.worldJourney.stones,stone.id])];
  game.worldJourney.seen=[...new Set([...game.worldJourney.seen,node.key])];
  game.gold=1_000_000;
  for(const m of game.party){
    m.lv=rank*10-5;m.xp=123;
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.ok(session.startNew(game));
  startRun(activeData,session,{dungeonId:node.id,worldStoneId:stone.id,seed:117,stoneId:'00'});
  assert.deepEqual(session.run.collectionXpStarRates,activeData.balance.rewards.level_based_xp.collection_xp_star_rates);
  startNextBattle(activeData,session);
  if(session.run.state==='bounty_choice')chooseWorldBounty(activeData,session,'skip',session.run.bountyEncounter.instanceId);
  return {session,storage,node};
}

function settle(rank,{preD=false,changed=false,unscaledDeparture=false}={}){
  const initial=unscaledDeparture?unscaled:data;
  const {session,storage,node}=depart(rank,initial);
  const rate=preD||unscaledDeparture?1:rates[rank-1];
  const live=changed?alteredRates(Array(12).fill(2)):data;
  session.updateRun(run=>{
    if(preD)delete run.collectionXpStarRates;
    run.battle.learningRewards={answers:5,total:5.8};
    run.battle.enemies.forEach(e=>{e.hp=0;});
    run.battle.result='win';
  });
  const resumed=new GameSession({storage});
  assert.equal(resumed.loadStatus,'ok');
  normalizeSessionGame(live,resumed);
  const base=battleRewards(unscaled,resumed.game,resumed.run.battle,{dungeonId:node.id});
  const expected=base.xp.map(x=>Math.round(Math.round(x*rate)*5.8/5));
  assert.ok(base.xp.some(x=>x>0));
  const levelsBefore=resumed.game.party.map(m=>[m.lv,m.xp]);
  const report=afterBattle(live,resumed);
  assert.deepEqual(report.growth.map(row=>row.xp),expected);
  assert.deepEqual(report.growth.map(row=>row.ap),base.ap);
  for(const [i,m] of resumed.game.party.entries()){
    let [lv,xp]=levelsBefore[i];xp+=expected[i];while(lv<120&&xp>=xpToNext(data,lv)){xp-=xpToNext(data,lv);lv++;}
    assert.deepEqual([m.lv,m.xp],[lv,lv===120?0:xp]);
  }
  const again=new GameSession({storage});
  assert.deepEqual(again.game.party,resumed.game.party);
  assert.throws(()=>afterBattle(live,again),/戦闘はまだ終わっていません/);
  return {report,game:resumed.game,run:resumed.run};
}

test('★4・11の公開遠征で勝利前再読込・学習補正・旧v5の1倍・報酬二重払い禁止を確認',()=>{
  for(const rank of [4,11]){
    const current=settle(rank),old=settle(rank,{preD:true}),pinned=settle(rank,{changed:true});
    assert.deepEqual(pinned.report.growth,current.report.growth);
    assert.notDeepEqual(current.report.growth.map(r=>r.xp),old.report.growth.map(r=>r.xp));
    assert.deepEqual(current.report.loot,old.report.loot);
    assert.equal(current.game.gold,old.game.gold);
    assert.deepEqual(current.run.backpack,old.run.backpack);
    assert.deepEqual(current.report.growth.map(r=>r.ap),old.report.growth.map(r=>r.ap));
  }
});

test('旧セーブのLv・保持EXPは読み込み時に変更しない',()=>{
  const game=newGame(),storage=new MemoryStorage();
  game.party[0].lv=29;game.party[0].xp=1234;
  assert.ok(new GameSession({storage}).startNew(game));
  const loaded=new GameSession({storage});normalizeSessionGame(data,loaded);
  assert.equal(loaded.game.party[0].lv,29);assert.equal(loaded.game.party[0].xp,1234);
});
