import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {SAVE_KEY} from '../js/save-format.js';
import {LEARNING_KEY} from '../js/storage.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {PRIOR_MAGIC_MATERIAL_IDS,priorMagicMaterialId} from './fixtures/magic-stone-retired-materials.js';
import {stackSellStock,stackSellPrice} from '../js/shop-selling.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const old=PRIOR_MAGIC_MATERIAL_IDS.filter(id=>!data.materials.has(id));
const fresh=()=>createNewGame(data,defaultPartySpecs(data));

test('historical ID ledger contains 109 former materials; removed stock is not a drop, recipe or shop material',()=>{
  assert.equal(PRIOR_MAGIC_MATERIAL_IDS.filter(id=>id.startsWith('ms_imprint_')).length,34);
  assert.equal(PRIOR_MAGIC_MATERIAL_IDS.filter(id=>id.startsWith('ms_unique_')).length,75);
  assert.equal(new Set(PRIOR_MAGIC_MATERIAL_IDS).size,109);
  assert.ok(old.includes('ms_imprint_warrior'));
  assert.ok(old.includes('ms_unique_low_eq3_moon_guard'));
  assert.ok(!priorMagicMaterialId('ms_imprint_never_existed'));
  const game=fresh();
  for(const id of old)game.storage.materials[id]=3;
  assert.ok(stackSellStock(data,game).every(entry=>!old.includes(entry.id)));
  for(const id of old)assert.throws(()=>stackSellPrice(data,'material',id),/素材が見つからない/);
  for(const item of magicStoneCatalog.listItems())for(const option of data.magicStoneRecipesV1.get(item.itemId).options)
    assert.ok(option.every(m=>!old.includes(m.id)),item.itemId);
});

test('retired material stock requires explicit reset; town, expedition snapshot and backpack are never silently changed',()=>{
  for(const scope of ['town','snapshot','backpack']){
    const storage=new MemoryStorage(),session=new GameSession({storage});
    const learning=JSON.stringify({v:2,words:{one:[1,2,3,4,1,0,1,1,1]}});
    storage.setItem(LEARNING_KEY,learning);
    const game=fresh();
    assert.ok(session.startNew(game));
    if(scope==='town')for(const [i,id] of old.entries())session.game.storage.materials[id]=i+1;
    else {
      startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:317});
      startNextBattle(data,session);
      const target=scope==='snapshot'?session.run.snapshot.storage.materials:session.run.backpack.materials;
      for(const [i,id] of old.entries())target[id]=i+1;
    }
    assert.ok(session.save());
    const raw=storage.getItem(SAVE_KEY),reopened=new GameSession({storage});
    const original=structuredClone(reopened.state);
    assert.throws(()=>normalizeSessionGame(data,reopened),/初期化/);
    assert.equal(reopened.save(),false);
    assert.deepEqual(reopened.state,original);
    assert.equal(storage.getItem(SAVE_KEY),raw);
    assert.equal(storage.getItem(LEARNING_KEY),learning);
    // Reset only the synthetic save, using the existing explicit path.
    assert.ok(reopened.deleteSave());const next=new GameSession({storage});
    assert.ok(next.startNew(fresh()));normalizeSessionGame(data,next);
    assert.deepEqual(next.game.storage.materials,{});
    assert.equal(storage.getItem(LEARNING_KEY),learning);
  }
});

test('unregistered impostor IDs and invalid quantities remain rejected, with raw save untouched',()=>{
  for(const [id,n] of [['ms_imprint_never_existed',1],['ms_unique_low_never_existed',1],['imprint_stone_warrior_low',1],['ms_imprint_warrior',-1],['ms_imprint_warrior',1.5]]){
    const storage=new MemoryStorage(),s=new GameSession({storage}),game=fresh();
    game.storage.materials[id]=n;
    assert.ok(s.startNew(game));
    const raw=storage.getItem(SAVE_KEY);
    assert.throws(()=>normalizeSessionGame(data,s),/不正|初期化|混在/);
    assert.equal(s.save(),false);
    assert.equal(storage.getItem(SAVE_KEY),raw);
  }
});
