import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {materialCatalogRows,filterMaterialCatalog} from '../js/ui/material-catalog-view.js';
import {lootCatalogRows,filterLootCatalogRows} from '../js/ui/loot-catalog-view.js';
import {dropRefreshMonsterInfo} from '../js/ui/drop-refresh-catalog.js';
import {equipmentModels,magicEffects,materialSources,projectEquipment,projectMaterials,projectMagic,sourceGroups} from '../../docs/design/equipment-ui-20261229/ui4/catalog-model.mjs';
const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const data=await loadLiveData({adventureV4:false});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const root='../../docs/design/equipment-ui-20261229/';
const gear=equipmentModels(read(root+'ui4/sample-equipment.json'));
const magic=magicEffects(read('../../docs/design/equipment-magic-stones-20261229/magic-stone-candidate.json'));
const material=materialSources(read(root+'ui4/sample-materials.json'));
test('品質図鑑の品質4段階・匿名未確認',()=>{
  assert.equal(gear.length,15);
  const visible=projectEquipment(gear,{[gear[0].id]:1});
  assert.equal(visible.length,1);assert.equal(visible[0].quality_base.length,2);
  assert.equal(visible[0].quality_rule,undefined);
  assert.equal(projectEquipment(gear,{},true).length,15);
  assert.throws(()=>equipmentModels({models:[gear[0],gear[0]]}));
});
test('魔石63系統・693品の一意性と公開境界',()=>{
  assert.equal(magic.length,63);
  const items=magic.flatMap(x=>x.variants);
  assert.equal(items.length,693);assert.equal(new Set(items.map(x=>x.id)).size,693);
  assert.equal(projectMagic(magic,new Set([magic[0].id])).length,1);
});
test('固有素材は入手済みと判明済みの敵・地点のみ。片方だけ既知でも入手先を漏らさない',()=>{
  const s=material.sources[0];
  const history={materials:new Set([s.material_id]),enemies:new Set([s.enemy_id]),sites:new Set()};
  let rows=projectMaterials(material,history);
  assert.equal(rows.length,1);assert.equal(rows[0].sources.length,0);
  assert.deepEqual(sourceGroups(rows,'site'),[]);
  history.sites.add(s.dungeon_id);
  rows=projectMaterials(material,history);
  assert.ok(rows[0].sources.length);
  assert.equal(sourceGroups(rows,'enemy')[0].name,s.enemy_name);
  assert.equal(projectMaterials(material,history,true).length,material.rows.length);
});
test('現行素材図鑑は未入手未判明を列挙しない・消費済みを維持・討伐5回から既知地点のドロップを反映',()=>{
  const game=fresh();
  const before=structuredClone(game);
  const start=materialCatalogRows(data,game);
  assert.ok(start.every(r=>r.collected));assert.deepEqual(game,before);
  const site=data.worldRoutes.nodes.find(n=>!n.pending&&n.habitat?.some(h=>dropRefreshMonsterInfo(data,game,data.monsters.get(h.id),n.id)?.rewards?.some(r=>r.materials.some(m=>data.materials.has(m.id)))));
  assert.ok(site);
  const monster=site.habitat.map(h=>data.monsters.get(h.id)).find(m=>dropRefreshMonsterInfo(data,game,m,site.id)?.rewards?.some(r=>r.materials.some(x=>data.materials.has(x.id))));
  const candidate=dropRefreshMonsterInfo(data,game,monster,site.id).rewards.flatMap(r=>r.materials).find(x=>data.materials.has(x.id));
  game.discoveredMaterials??={};game.discoveredMaterials[candidate.id]=true;delete game.storage.materials[candidate.id];
  game.catalog={monsters:[monster.id],defeats:{[monster.id]:4}};
  game.catalog.encounterSites={[monster.id]:{[site.id]:[1]}};
  game.worldJourney.seen=[site.key];
  const r4=materialCatalogRows(data,game).find(r=>r.id===candidate.id);
  assert.equal(r4.collected,true);assert.equal(r4.owned,0);assert.equal(r4.sources.length,0);
  game.catalog.defeats[monster.id]=5;
  const snapshot=structuredClone(game),r5=materialCatalogRows(data,game);
  const result=r5.find(r=>r.id===candidate.id);
  assert.ok(result.sources.some(s=>s.siteId===site.id&&s.monsterId===monster.id));
  assert.ok(filterMaterialCatalog(r5,{collectedOnly:true}).some(r=>r.id===candidate.id));
  assert.deepEqual(filterMaterialCatalog(r5,{rank:'-1'}),[]);
  assert.deepEqual(game,snapshot);
});
test('戦利品図鑑の地域絞り込みは購入済みの地点だけ',()=>{
  const g=fresh();g.worldJourney.seen=data.worldRoutes.nodes.map(n=>n.key);g.habitatPurchases=['map1_grassland'];
  const rows=lootCatalogRows(data,g);assert.equal(rows.length,1);
  assert.equal(filterLootCatalogRows(rows,{region:rows[0].region}).length,1);
  assert.equal(filterLootCatalogRows(rows,{region:'-1'}).length,0);
});
if(process.env.UI4_A2_JSON)test('A2全844型3376品質の実データを検証',()=>{
  const fullGear=equipmentModels(JSON.parse(readFileSync(process.env.UI4_A2_JSON)));
  assert.equal(fullGear.length,844);assert.equal(fullGear.reduce((n,r)=>n+r.quality_base.length,0),3376);
});
if(process.env.UI4_B_JSON)test('B全74素材86地点行の実データを検証',()=>{
  const fullB=materialSources(JSON.parse(readFileSync(process.env.UI4_B_JSON)));
  assert.equal(fullB.rows.length,74);assert.equal(fullB.sources.length,86);
});
