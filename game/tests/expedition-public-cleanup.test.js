import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { MemoryStorage } from './helpers.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, runRoute, runFloorRow, returnItems, returnToTown, flushPendingLoot, updateAdventureCombatV4 } from '../js/dungeon.js';
import { adventureContextV4, quoteAdventureEffectsV4 } from '../js/adventure-effects-v4.js';
import { jewelPayment } from '../js/material-economy-a.js';

const data=await loadLiveData();
const retired=['worldClears','bountyLure','explorationPlan','explorationNotices','layoutVersion','introRouteVersion',
  'rarityCrystalDrops','dungeonLootGeneration','monsterMaterialDropVersion','introCraftingVersion','map1CraftingVersion',
  'regionalCraftingVersion','regionalEssenceVersion','worldSeason','alchemySlots','alchemyReward','alchemyEncounter','dropIncense'];
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
function fixture(node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland')){
  const storage=new MemoryStorage(),s=new GameSession({storage,now:()=>123});
  const game=fresh();
  const stone=data.worldRoutes.stones.find(st=>st.region===(node.region??1));
  if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
  if(!game.worldJourney.seen.includes(node.key))game.worldJourney.seen.push(node.key);
  s.startNew(game);
  return {s,storage,options:{dungeonId:node.id,worldStoneId:stone.id,seed:48312,stoneId:'00',quizState:{}}};
}
const clean=run=>{for(const key of retired)assert(!Object.hasOwn(run,key),key);};
function next(s){
  startNextBattle(data,s);
  if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'challenge',s.run.bountyEncounter.instanceId);
}
function win(s){
  s.run.battle.enemies.forEach(e=>e.hp=0);
  s.run.battle.result='win';
  afterBattle(data,s);
}
test('全123地点の公開遠征は旧素材・探索・地図世代を生成せず、現行スナップショットを保存する',()=>{
  for(const node of data.worldRoutes.nodes){
    const {s,storage,options}=fixture(node);
    startRun(data,s,options);
    clean(s.run);
    assert.equal(s.run.worldDiscoveryVersion,1);
    assert.equal(s.run.route.length,node.battles);
    assert.equal(s.run.affixDesignVersion,4);
    assert.equal(s.run.adventureStonesV3,true);
    assert.equal(s.run.jewelDropMultiplier,1);
    const restored=new GameSession({storage,now:()=>123});
    normalizeSessionGame(data,restored);
    assert.deepEqual(restored.run.route,s.run.route);
    next(restored);
    assert.ok(restored.run.battle.enemies.length);
    clean(restored.run);
  }
});
test('現行A遠征の不足階層は旧マスターから再構成しない',()=>{
  const {s,options}=fixture();startRun(data,s,options);
  const invalid={...s.run,route:undefined};
  assert.throws(()=>runRoute(data,invalid),/遠征ルートの保存情報/);
  assert.equal(invalid.route,undefined);
  assert.throws(()=>runFloorRow(data,{...s.run,floor:999}),/階層情報が不正/);
});
test('旧方式の引数・地点は出発前に拒否し、保存済み進行を変えない',()=>{
  const {s,storage,options}=fixture();
  const before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  for(const old of [{dungeonId:'windward_plain'},{bountyLure:true},{dropIncenseId:'search_g1'},{incenseSelection:{combat:{id:'healing_incense'}}}]){
    assert.throws(()=>startRun(data,s,{...options,...old}),/冒険先|旧方式/);
    assert.deepEqual(s.state,before);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
test('踏破時は未整理戦利品があれば帰還を拒否、自動格納後は無料帰還・二重精算防止',()=>{
  const {s,storage,options}=fixture();startRun(data,s,options);
  while(s.run.state==='ready'){next(s);win(s);}
  assert.equal(s.run.state,'cleared');
  const id='star_luck_low',feather=s.game.items.return_feather,stock=s.game.storage.materials[id]??0,bag=s.run.backpack.materials[id]??0;
  s.updateRun(run=>{run.pendingLoot=[{type:'material',id,count:2}];});
  const before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  assert.throws(()=>returnToTown(data,s),/拾った物/);
  assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  flushPendingLoot(data,s);flushPendingLoot(data,s);
  assert.equal(s.run.backpack.materials[id],bag+2);
  returnToTown(data,s);
  assert.equal(s.game.items.return_feather,feather);
  assert.equal(s.game.storage.materials[id],stock+bag+2);
  assert.throws(()=>returnToTown(data,s),/遠征中ではありません/);
});
test('途中帰還は羽・readyのみ、未整理戦利品があると追加効果も購入できない',()=>{
  const {s,storage,options}=fixture();startRun(data,s,options);
  const entry={key:'offense',target:'physical'},cost=jewelPayment(1,entry.key,entry.target);
  s.updateRun((run,game)=>{game.storage.materials[cost.id]=cost.count;run.pendingLoot=[{type:'material',id:'star_luck_low',count:1}];});
  const quote=quoteAdventureEffectsV4(s.game,adventureContextV4(data,s.game,s.run.dungeonId),[entry]);
  const before=structuredClone(s.state),raw=storage.getItem(SAVE_KEY);
  assert.deepEqual(returnItems(data,s.game,s.run),[]);
  assert.throws(()=>returnToTown(data,s,'return_feather'),/拾った物/);
  assert.throws(()=>updateAdventureCombatV4(data,s,'combat',entry,quote),/戦闘の合間/);
  assert.deepEqual(s.state,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  flushPendingLoot(data,s);
  assert.deepEqual(returnItems(data,s.game,s.run),['return_feather']);
  assert.throws(()=>returnToTown(data,s),/踏破後/);
  returnToTown(data,s,'return_feather');
  assert.equal(s.game.items.return_feather,undefined);
  assert.equal(s.game.storage.materials.star_luck_low,1);
});
test('公開画面は旧廃棄・旧休息・旧探索通知を描画しない',()=>{
  const page=readFileSync(new URL('../js/pages/dungeon-page.js',import.meta.url),'utf8');
  assert.doesNotMatch(page,/lootActions|resolveLoot|continueRun|explorationNotices|return_point|バックパックがいっぱい/);
  assert.match(page,/flushPendingLoot/);
  assert.match(page,/createDungeonDiscoveries/);
});
