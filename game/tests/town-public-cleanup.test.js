import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {guildHabitatInfo,guildHabitatInfos} from '../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../js/guild-habitat-rewards.js';
import {guildMaterialA,MATERIAL_A_CONFIG} from '../js/material-economy-a.js';
import {CHAMPION_TIERS,grantChampionVictory} from '../js/arena-champions.js';
import {luckStone} from '../js/adventure-stones-v3.js';
import {drawStudyReward,recordStudy,journalStatus,studyGradeWeights,studyMaterialRange} from '../js/study-journal.js';
import * as town from '../js/town.js';
import {readJson,MemoryStorage} from './helpers.js';
import {GameSession} from '../js/save.js';

const data=await loadLiveData(),nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const config=readJson('study_rewards.json');
const unlock=(g,t)=>{g.cleared[nodes.find(n=>n.rank===t.rank&&n.fixedBattles?.[n.battles]?.boss).id]=1;};
function record(g,star){
  g.cleared[nodes.find(n=>n.rank===star).id]=1;
  recordStudy(g,config,{date:'2026-12-28',category:'英会話',minutes:60},'2026-12-28',data);
}

test('町の公開モジュールに旧バッグ・調合素材解析を残さない',()=>{
  assert.equal(town.parseMaterialNeed,undefined);assert.equal(town.matchesNeed,undefined);
  const g=fresh();assert(town.itemShopStock(data,g).some(row=>row.item.id==='return_feather'&&row.price===5000));
});
test('全123地点の一括図鑑と地点別の見積りが一致、未発見・未購入は除外',()=>{
  const g=fresh();
  const hidden=nodes.at(-1),visible=nodes[0];
  g.worldJourney.seen=[visible.key];
  g.habitatPurchases=[visible.id,hidden.id];
  assert.deepEqual([...guildHabitatInfos(data,g).keys()],[visible.id]);
  assert.equal(guildHabitatInfo(data,g,hidden.id),null);
  g.worldJourney.seen=nodes.map(n=>n.key);g.habitatPurchases=nodes.map(n=>n.id);
  const ids=catalogMonsters(data).map(m=>m.id);g.catalog={monsters:ids,defeats:Object.fromEntries(ids.map(id=>[id,5]))};
  g.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  const all=guildHabitatInfos(data,g);assert.equal(all.size,123);
  for(const node of nodes) assert.deepEqual(all.get(node.id),guildHabitatInfo(data,g,node.id));
  const state=habitatRewardState(data,g);assert.equal(state.sites.size,123);assert.equal(state.regions.size,20);assert.ok(state.worldAll.complete);
  for(const row of state.rows){
    assert.deepEqual(row.materials,guildMaterialA(row.key,g.storage.materials).materials,row.key);
    assert.ok(Object.keys(row.materials).every(id=>data.materials.has(id)));
  }
  const ready=state.sites.get(visible.id)[0],before=g.gold;
  claimHabitatReward(data,g,ready.key,ready.choices?.[0]);
  assert.equal(g.gold,before+ready.gold);
  assert.throws(()=>claimHabitatReward(data,g,ready.key),/受取済/);
});
test('覇者12階級の現行報酬が登録時から星運のみで、異常残高を原子的に拒否',()=>{
  for(const t of CHAMPION_TIERS){
    const g=fresh();unlock(g,t);const id=luckStone(t.rank<=4?0:t.rank<=9?1:2),n=t.rank===12?6:3;
    assert.deepEqual(data.championArenaRewards.get(t.id).materials,{[id]:n});
    g.storage.materials[id]=Number.MAX_SAFE_INTEGER;
    const before=structuredClone(g);
    assert.throws(()=>grantChampionVictory(data,g,t.id),/所持数/);assert.deepEqual(g,before);
    g.storage.materials[id]=0;g.gold=Number.MAX_SAFE_INTEGER;
    const max=structuredClone(g);assert.throws(()=>grantChampionVictory(data,g,t.id),/所持金/);assert.deepEqual(g,max);
    g.gold=0;const r=grantChampionVictory(data,g,t.id);
    assert.equal(g.gold,r.gold);assert.equal(g.storage.materials[id],n);assert.equal(grantChampionVictory(data,g,t.id),null);
  }
});
test('学習ガチャ全12★：固定G・魔晶石の等級1回抽選、廃止ガチャと不正残高は消費なし',()=>{
  for(let star=1;star<=12;star++){
    const g=fresh();record(g,star);const rank='star'+star;
    const status=journalStatus(g,config,data);assert.equal(status.rank,rank);
    const count=Math.round(MATERIAL_A_CONFIG.referenceGoldByStar[star-1]*.1);
    assert.equal(studyMaterialRange(data,config.ranks[rank],'gold',rank),count.toLocaleString('ja-JP')+' G');
    for(const kind of ['stone','powder','essence','equipment','imprint'])assert.throws(()=>drawStudyReward(g,data,config,kind),/選択/);
    g.gold=Number.MAX_SAFE_INTEGER;const snapshot=structuredClone(g);
    assert.throws(()=>drawStudyReward(g,data,config,'gold'),/不正/);assert.deepEqual(g,snapshot);
    g.gold=0;
    assert.equal(drawStudyReward(g,data,config,'gold',()=>{throw Error('固定報酬に乱数不要');}).count,count);
    for(let grade=0;grade<3;grade++){
      const a=fresh();record(a,star);
      const weights=studyGradeWeights(rank,'luck');
      const point=(weights.slice(0,grade).reduce((sum,x)=>sum+x,0)+weights[grade]/2)/100;
      const id=luckStone(grade);
      a.storage.materials[id]=Number.MAX_SAFE_INTEGER;
      const before=structuredClone(a);assert.throws(()=>drawStudyReward(a,data,config,'luck',()=>point),/不正/);assert.deepEqual(a,before);
      a.storage.materials[id]=0;
      let rolls=0;const r=drawStudyReward(a,data,config,'luck',()=>{rolls++;return point;});
      assert.equal(rolls,1);assert.equal(r.id,id);assert.equal(r.count,1);assert.equal(a.studyJournal.draws.length,1);
    }
  }
});
test('現行学習報酬は町取引で確定・再読込、保存失敗ならチケットもGも維持',()=>{
  const g=fresh();record(g,1);
  const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(g);
  const before=structuredClone(s.game);
  const old=storage.setItem;storage.setItem=()=>{throw Error('quota fixture');};
  assert.throws(()=>s.transactTown(game=>drawStudyReward(game,data,config,'gold')),/保存/);
  assert.deepEqual(s.game,before);storage.setItem=old;
  const r=s.transactTown(game=>drawStudyReward(game,data,config,'gold'));
  const loaded=new GameSession({storage});loaded.load(data);
  assert.equal(loaded.game.gold,before.gold+r.count);
  assert.equal(journalStatus(loaded.game,config,data).available,0);
});
