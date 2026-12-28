import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,afterBattle,chooseWorldBounty,flushPendingLoot,returnToTown,runFloorRow,seededRng} from '../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {materialASite,rollClearMaterialA,jewelId,MATERIAL_A_CONFIG} from '../js/material-economy-a.js';
import {equipStone,imprintStone} from '../js/adventure-stones-v3.js';
import {chooseAuthoredFormation,formationKey} from '../js/encounter-shared.js';

const data=await loadLiveData();
assert.equal(data.currentBattleOnly,true);
assert.equal(data.materialCleanupVersion,2);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
function fresh(site){
 const storage=new MemoryStorage(),s=new GameSession({storage});
 const game=createNewGame(data,defaultPartySpecs(data)),node=nodes.find(n=>n.id===site);
 // Isolated test fixture: unlock the target visit, not a simulated natural progression.
 if(!game.worldJourney.seen.includes(node.key))game.worldJourney.seen.push(node.key);
 s.startNew(game);
 return {s,storage,node};
}
function reload(storage){const s=new GameSession({storage});normalizeSessionGame(data,s);return s;}
function next(s){
 startNextBattle(data,s);
 if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
 assert(s.run.battle);
}
function win(s){
 s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';
 const result=afterBattle(data,s);flushPendingLoot(data,s);return result;
}
function flee(s){s.run.battle.result='fled';return afterBattle(data,s);}

test('現行全123地点: 初踏破保証は一度限り、再踏破の通常抽選とは独立',()=>{
 assert.equal(nodes.length,123);
 for(const node of nodes){
  const profile=materialASite(node.id),choice={kind:profile.equip[1][0],family:profile.imprint[1][0]};
  const expected={[equipStone(choice.kind)]:1,[imprintStone(choice.family,0)]:1};
  const tutorial=MATERIAL_A_CONFIG.clear.tutorialOnly;
  if(node.id===tutorial.siteId)expected[jewelId(tutorial.jewel)]=tutorial.count;
  assert.deepEqual(rollClearMaterialA(node.id,node.rank,true,()=>.999999,choice),expected,node.id);
  assert.deepEqual(rollClearMaterialA(node.id,node.rank,false,()=>.999999,choice),{},node.id);
  assert(Object.keys(rollClearMaterialA(node.id,node.rank,false,()=>0)).length>0,node.id);
 }
});

test('現行遠征: 初踏破の選択・精算・セーブ再開・再踏破・二重精算拒否',()=>{
 const site='map1_grassland';let {s,storage}=fresh(site);const profile=materialASite(site);
 const choice={kind:profile.equip[1][0],family:profile.imprint[1][0]};
 for(let repeat=0;repeat<2;repeat++){
  const ctx=adventureContextV4(data,s.game,site),quote=quoteAdventureEffectsV4(s.game,ctx,[]);
  assert.equal(ctx.cleared,repeat>0);
  if(!repeat)quote.firstStoneChoice=choice;
  else assert.throws(()=>startRun(data,s,{dungeonId:site,seed:112,adventureQuote:{...quote,firstStoneChoice:choice}}),/初踏破報酬/);
  startRun(data,s,{dungeonId:site,seed:112+repeat,adventureQuote:quote});
  let final;
  for(let i=0;i<20&&s.run.state!=='cleared';i++){next(s);final=win(s);}
  assert.equal(s.run.state,'cleared');assert.equal(s.game.cleared[site],repeat+1);
  const drops=Object.fromEntries(final.loot.clearMaterials.map(x=>[x.id,x.count]));
  if(!repeat){assert(drops[equipStone(choice.kind)]>=1);assert(drops[imprintStone(choice.family,0)]>=1);assert(drops[jewelId('status:limit')]>=2);}
  else assert((drops[jewelId('status:limit')]??0)<=1);
  s=reload(storage);assert.equal(s.game.cleared[site],repeat+1);
  assert.throws(()=>afterBattle(data,s),/戦闘はまだ/);
  returnToTown(data,s);s=reload(storage);assert.equal(s.game.cleared[site],repeat+1);
  assert.throws(()=>returnToTown(data,s),/遠征中ではありません/);
 }
});

for(const [site,floor] of [['map1_grassland',1],['map1_hill',3]])test(`現行ランダム編成: ${site} ${floor}階の逃亡再挑戦と保存読込`,()=>{
 let {s,storage}=fresh(site);startRun(data,s,{dungeonId:site,seed:37});
 while(s.run.floor<floor){next(s);win(s);}
 const row=runFloorRow(data,s.run);assert(!row.worldFixedEncounter);
 const before=structuredClone({earned:s.run.earned,backpack:s.run.backpack,cleared:s.game.cleared});
 const observed=new Set();let previous=null;
 for(let attempt=0;attempt<12;attempt++){
  // An optional bounty offer uses its own random draws. Resolve it before verifying ordinary encounters.
  if(s.run.bounty?.floor===floor&&!s.run.bountyEncounter){next(s);flee(s);s=reload(storage);}
  const state={rng:s.run.rng},avoid=s.run.retryFormation;
  const expected=chooseAuthoredFormation(row.worldEncounter.formation,seededRng(state),data,null,avoid);
  if(previous)assert.equal(avoid,previous);
  const key=formationKey(expected.enemies);if(avoid)assert.notEqual(key,avoid);previous=key;
  next(s);assert.equal(s.run.battle.enemies[0].formationId,expected.id);
  assert.notEqual(s.run.rng,state.rng);observed.add(expected.id);
  for(const e of s.run.battle.enemies){assert.equal(e.hp,e.maxHp);assert.equal(e.mp,e.maxMp);e.hp=1;}
  // Reloading an active battle does not reroll it; only successful flee followed by a retry does.
  s.save();s=reload(storage);assert.equal(s.run.battle.enemies[0].formationId,expected.id);
  const result=flee(s);assert.equal(result.loot,null);assert.deepEqual(result.growth,[]);
  s=reload(storage);assert.equal(s.run.floor,floor);assert.equal(s.run.battleIndex,0);assert.equal(s.run.state,'ready');
  assert.deepEqual({earned:s.run.earned,backpack:s.run.backpack,cleared:s.game.cleared},before);
 }
 assert(observed.size>1);
});

test('現行中ボス・最終ボス: 逃亡・再読込でも固定編成を保持して初期状態に戻す',()=>{
 const site='map1_castle';let {s,storage}=fresh(site);startRun(data,s,{dungeonId:site,seed:37});let fixed=0;
 for(let i=0;i<20&&s.run.state!=='cleared';i++){
  const row=runFloorRow(data,s.run);next(s);
  if(row.worldFixedEncounter){
   fixed++;const original=s.run.battle.enemies.map(e=>({id:e.monsterId,hp:e.maxHp,mp:e.maxMp}));
   assert.deepEqual(original.map(e=>e.id),row.worldFixedEncounter.enemies);
   s.run.battle.enemies.forEach(e=>{e.hp=1;e.mp=0;e.statuses.poison={turns:3};});flee(s);s=reload(storage);next(s);
   assert.deepEqual(s.run.battle.enemies.map(e=>({id:e.monsterId,hp:e.hp,mp:e.mp})),original);
   assert(s.run.battle.enemies.every(e=>!Object.keys(e.statuses).length));
  }
  win(s);
 }
 assert(fixed>=2);assert.equal(s.run.state,'cleared');
});
