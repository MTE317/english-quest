import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { MemoryStorage, readJson } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_V4_KEY, LEARNING_KEY } from '../js/storage.js';
import { makeGear, equipmentPerformance } from '../js/character.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, returnToTown } from '../js/dungeon.js';
import { bulkSellTargets } from '../js/bulk-gear-selling.js';
import { sellGear } from '../js/town.js';
import { dismantle, bulkDismantleTargets } from '../js/workshop.js';
import { setStoredGearProtection } from '../js/storage-list.js';

function dataWithRarity(enabled=true) {
  const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('recipe_unlocks.json')};
  raw.balance.loot_refresh.active=true;
  raw.balance.loot_refresh.rarityFirst.enabled=enabled;
  return buildGameData(raw);
}
const data=dataWithRarity();
const previous=dataWithRarity(false);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));

function cleared(storage=new MemoryStorage()) {
  const game=fresh(),staleGear=makeGear(game,'sword_t2',{enh:3,rarity:'rare',affixes:{STR:4}});
  game.storage.gear.push(staleGear);
  setStoredGearProtection(game,staleGear.uid,true);
  game.storage.materials.slime_mat=6;
  game.unlockedJobs.push('samurai');
  const s=new GameSession({storage});
  s.startNew(game);
  assert.ok(storage.getItem(SAVE_V4_KEY));
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:18005,quizState:{asked:0}});
  for(let i=0;i<3;i++){
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
    s.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
    afterBattle(data,s);
  }
  assert.ok(s.run.backpack.gear.length>0);
  return {s,storage,staleGear};
}

test('2タブから新旧装備を含むv4遠征を同時に帰還させても戦利品は一度しか精算されない',()=>{
  const {s,storage,staleGear}=cleared(), bag=structuredClone(s.run.backpack);
  const learning=JSON.stringify({v:2,words:{word1:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const b=new GameSession({storage});
  returnToTown(data,s);
  assert.throws(()=>returnToTown(data,b),/別の画面で更新/);
  assert.ok(b.inDungeon);
  assert.deepEqual(b.run.backpack,bag);
  const reopened=new GameSession({storage});
  assert.equal(reopened.run,null);
  for(const gear of bag.gear) assert.deepEqual(reopened.game.storage.gear.filter(x=>x.uid===gear.uid),[gear]);
  assert.deepEqual(reopened.game.storage.gear[0],staleGear);
  assert.deepEqual(equipmentPerformance(data,null,staleGear),equipmentPerformance(previous,null,staleGear));
  assert.equal(reopened.game.storage.materials.slime_mat,6);
  assert.ok(reopened.game.unlockedJobs.includes('samurai'));
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('v4帰還を保存できなければバッグ・倉庫を変更せず、保存復帰後に精算できる',()=>{
  class BlockingStorage extends MemoryStorage {
    setItem(k,v){ if(this.blocked&&k===SAVE_V4_KEY)throw Error('quota'); super.setItem(k,v); }
  }
  const {s,storage}=cleared(new BlockingStorage()), game=structuredClone(s.game), run=structuredClone(s.run);
  const saved=storage.getItem(SAVE_V4_KEY);
  storage.blocked=true;
  assert.throws(()=>returnToTown(data,s),/帰還を取り消し/);
  assert.deepEqual(s.game,game);
  assert.deepEqual(s.run,run);
  assert.equal(storage.getItem(SAVE_V4_KEY),saved);
  storage.blocked=false;
  returnToTown(data,s);
  assert.equal(s.run,null);
  for(const gear of run.backpack.gear)assert.equal(s.game.storage.gear.filter(x=>x.uid===gear.uid).length,1);
});

test('装備保護は保存後も単品と一括の売却・分解の双方を止める',()=>{
  const storage=new MemoryStorage(),game=fresh(),s=new GameSession({storage});
  const gear=makeGear(game,'sword_t2',{enh:1,rarity:'rare'});
  game.storage.gear.push(gear);
  s.startNew(game);
  s.transactTown(g=>setStoredGearProtection(g,gear.uid,true));
  const asTown=new GameSession({storage}),g=asTown.game,stored=g.storage.gear[0];
  const selectors={stars:[1],rarities:['rare'],includeEnhanced:true};
  assert.equal(stored.locked,true);
  assert.deepEqual(bulkSellTargets(data,g,selectors),[]);
  assert.deepEqual(bulkDismantleTargets(data,g,selectors),[]);
  assert.throws(()=>sellGear(data,g,stored.uid),/保護/);
  assert.throws(()=>dismantle(data,g,stored));
  assert.equal(g.storage.gear.length,1);
  assert.throws(()=>setStoredGearProtection(g,0,true));
  asTown.transactTown(g=>setStoredGearProtection(g,gear.uid,false));
  assert.equal(bulkSellTargets(data,asTown.game,selectors).length,1);
  assert.equal(bulkDismantleTargets(data,asTown.game,selectors).length,1);
  assert.equal(bulkSellTargets(data,asTown.game,{...selectors,includeEnhanced:false}).length,0);
  assert.equal(bulkDismantleTargets(data,asTown.game,{...selectors,includeEnhanced:false}).length,0);
});
