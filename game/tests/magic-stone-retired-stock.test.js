import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {SAVE_KEY} from '../js/save-format.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {PRIOR_MAGIC_MATERIAL_IDS,priorMagicMaterialId} from '../js/magic-stone-retired-materials.js';
import {stackSellStock,stackSellPrice} from '../js/shop-selling.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const old=PRIOR_MAGIC_MATERIAL_IDS.filter(id=>!data.materials.has(id));
const fresh=()=>createNewGame(data,defaultPartySpecs(data));

test('allowlist is restricted to 109 actual former materials; removed stock is not a drop, recipe or shop material',()=>{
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

test('old actual material quantities survive town save/reopen and in-progress expedition snapshot/backpack exactly',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  const game=fresh();
  for(const [i,id] of old.entries())game.storage.materials[id]=i+1;
  const oldStock=structuredClone(game.storage.materials);
  assert.ok(session.startNew(game));
  const reopened=new GameSession({storage});normalizeSessionGame(data,reopened);
  assert.deepEqual(reopened.game.storage.materials,oldStock);
  assert.ok(reopened.save());
  startRun(data,reopened,{dungeonId:'map1_grassland',stoneId:'00',seed:317});
  startNextBattle(data,reopened);
  for(const [i,id] of old.entries())reopened.run.backpack.materials[id]=i+2;
  const bag=structuredClone(reopened.run.backpack.materials);
  assert.ok(reopened.save());
  const resumed=new GameSession({storage});normalizeSessionGame(data,resumed);
  assert.deepEqual(resumed.game.storage.materials,oldStock);
  assert.deepEqual(resumed.run.snapshot.storage.materials,oldStock);
  assert.deepEqual(resumed.run.backpack.materials,bag);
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
