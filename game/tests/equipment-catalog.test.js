import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { equipmentCatalogRows } from '../js/ui/drop-refresh-catalog.js';
import { catalogEquipmentDetails } from '../js/ui/equipment-catalog-view.js';
import { NAMED_DROP_GENERATION } from '../js/drop-refresh-named.js';
import { dropRefreshPool } from '../js/drop-refresh.js';
import { rollBattleLoot } from '../js/loot.js';
import { equipmentBaseRows, equipmentEffectRows } from '../js/equipment-picker-model.js';
import { gearDef } from '../js/character.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const allEntries = game => equipmentCatalogRows(data,game).flatMap(row => row.entries);

test('公開地点の★別に現行の共通・固有装備を一度だけ登録し、盾とマントを防具に含める', () => {
  const rows = equipmentCatalogRows(data,fresh());
  assert.deepEqual(rows.map(row=>row.star),[1,2,3,4,5,6,7,8,9,10,11,12]);
  const entries = rows.flatMap(row=>row.entries);
  const ids = new Set(entries.map(entry=>entry.def.id));
  assert.equal(ids.size,entries.length);
  assert.equal(entries.filter(row=>row.def.unique).length,238);
  assert.equal(entries.filter(row=>!row.def.unique).length,1096);
  for (const id of ['gun_t2','whip_t2','scythe_t2','whip_t4','u_bulk_bark','u_baruk_cinder','starter_sword']) {
    assert.equal(ids.has(id),false,id);
  }
  for (const {star,entries} of rows) {
    const pool = dropRefreshPool(data,star).flatMap(row=>row.defs.map(def=>def.id));
    assert.deepEqual(entries.filter(row=>!row.def.unique).map(row=>row.def.id),pool);
    for (const {def,category} of entries) {
      assert.equal(def.star,star);
      assert.equal(category,({weapon:'weapon',accessory:'accessory',head:'armor',body:'armor',arm:'armor',shield:'armor',cloak:'armor'})[def.slot]);
    }
  }
});

test('持ち帰り履歴で解放し、倉庫・装備中・未登録品に依存しない。固有品の入手先は図鑑解放まで伏せる', () => {
  const game = fresh();
  game.catalog = {gear:['nd_squirrel_charm','nd_squirrel_charm','missing'],monsters:['nut_squirrel'],defeats:{nut_squirrel:4}};
  game.storage.gear.push({id:'sword_t2'});
  const entries = allEntries(game);
  assert.equal(entries.filter(row=>row.collected).length,1);
  assert.equal(catalogEquipmentDetails(data,game,entries.find(row=>row.def.id==='sword_t2')),null);
  const entry = entries.find(row=>row.collected);
  const details = () => catalogEquipmentDetails(data,game,entry);
  assert.equal(details().source,null);
  assert.deepEqual(details().variants[0].sites,[]);
  game.catalog.defeats.nut_squirrel = 5;
  game.catalog.encounterSites = {nut_squirrel:{map1_grassland:[1]}};
  assert.equal(details().source,data.monsters.get('nut_squirrel').name);
  assert.deepEqual(details().variants[0].sites,['川沿いの草原']);
});

test('全登録品の図鑑に必要Lv・重量・基礎値を表示し、UIDやセーブ内容を変えない', () => {
  const game = fresh();
  game.catalog = {gear:allEntries(game).map(row=>row.def.id)};
  game.worldJourney.seen = data.worldRoutes.nodes.map(node=>node.key);
  const before = structuredClone(game);
  for (const entry of allEntries(game)) {
    const {variants} = catalogEquipmentDetails(data,game,entry);
    for (const {item,level,weight,base} of variants) {
      assert.ok(item.name && item.id===entry.def.id);
      assert.equal(level,Math.max(1,(item.star-1)*10));
      assert.ok(Number.isFinite(weight));
      assert.ok(base.length && base.every(row=>Number.isFinite(row.value)),item.id);
    }
  }
  assert.deepEqual(game,before);
});

test('★1の全地点の共通装備と固有盾の図鑑値が、単一の最低等級ドロップ定義と一致する', () => {
  const game = fresh();
  const ruleSnapshot = {...game,worldVersion:2,dropRarityGeneration:1,namedDropGeneration:NAMED_DROP_GENERATION,dropLineupGeneration:data.dropRefreshRoleIdentityVersion};
  game.catalog = {gear:['sword_t2','u_old_road_knight_shield']};
  game.worldJourney.seen = ['map1_grassland','map1_old_road'].map(id=>data.worldRoutes.nodes.find(n=>n.id===id).key);
  const entries = allEntries(game);
  for (const dungeon of ['map1_grassland','map1_old_road']) {
    const enemy = dungeon==='map1_grassland' ? {monsterId:'slime'} : {monsterId:'map1_old_road_knight',boss:true};
    const loot = rollBattleLoot(data,game,dungeon,1,[enemy],()=>0,{ruleSnapshot});
    for (const gear of loot.gear) {
      const entry = entries.find(row=>row.def.id===gear.id);
      const {variants} = catalogEquipmentDetails(data,game,entry);
      assert.equal(variants.length,1);
      const variant = entry.def.unique ? variants[0] : variants.find(v=>v.sites.includes(data.dungeons.get(dungeon).name));
      const plain = {...gear,affixes:{}};
      assert.equal(variant.item.name,gearDef(data,gear).name);
      assert.deepEqual(variant.base,equipmentBaseRows(data,game.party[0],plain));
      assert.deepEqual(variant.effects,equipmentEffectRows(data,game.party[0],plain));
    }
  }
});
