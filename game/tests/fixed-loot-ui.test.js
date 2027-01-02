import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {fixedSiteLootView,fixedLootCatalogView} from '../js/ui/fixed-loot-view.js';
import {fixedDropDistribution} from '../js/fixed-equipment-drops.js';
import {materialASite,jewelId} from '../js/material-economy-a.js';
import {magicCoreId,magicSiteImprints} from '../js/magic-stone-economy.js';
import {catalystSources} from '../js/fixed-equipment-economy.js';
import {siteDropLabel} from '../js/fixed-drop-sites.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';

const data=await loadPublicGameData();
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
class MockNode{
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(key,value){this.attrs[key]=String(value);}
  addEventListener(key,fn){this.events[key]=fn;}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
}
function dom(t){
  const old={document:globalThis.document,Node:globalThis.Node};
  t.after(()=>Object.assign(globalThis,old));
  globalThis.Node=MockNode;
  globalThis.document={createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
}
const byClass=(root,cls)=>root.all().filter(n=>String(n.className??'').split(' ').includes(cls));
const percent=rate=>Number((rate*100).toFixed(1))+'%';

test('全公開地点の装備割合・優遇・素材候補を変更せず、共通品質情報を表示しない',t=>{
  dom(t);
  assert.ok(nodes.length>0);
  for(const node of nodes){
    const panel=fixedSiteLootView(data,node.id);
    const cards=byClass(panel,'fixed-loot-rate');
    const rates={weapon:0,armor:0,shield:0,cloak:0,accessory:0};
    for(const row of fixedDropDistribution(data.fixedEquipmentCatalog,node.rank,node.rank,{siteId:node.id}))
      rates[data.fixedEquipmentCatalog.get(row.id).category]+=row.probability;
    rates.gear=rates.shield+rates.cloak+rates.accessory;
    assert.deepEqual(cards.map(n=>n.attrs['data-category']),['weapon','armor','gear','shield','cloak','accessory']);
    for(const card of cards){
      const rate=rates[card.attrs['data-category']];
      assert.equal(byClass(card,'fixed-loot-rate-value')[0].textContent,percent(rate));
      const progress=card.all().find(n=>n.tag==='progress');
      assert.ok(Math.abs(Number(progress.attrs.value)-rate*100)<1e-8);
      assert.equal(progress.attrs.max,'100');
      assert.ok(progress.attrs['aria-label'].includes(percent(rate)));
      assert.equal(card.all().filter(n=>n.attrs['data-item-icon']).length,1);
    }
    const favored=siteDropLabel(node.id);
    assert.ok(byClass(panel,'fixed-loot-favored')[0].textContent.includes(favored==='優遇なし'?'なし':favored));
    assert.equal(byClass(panel,'fixed-loot-quality').length,0);
    assert.doesNotMatch(panel.textContent,/装備品質|次の★の装備/);
    const groups=[
      ['触媒',node.habitat.flatMap(h=>catalystSources(data.monsters.get(h.id)?.types))],
      ['魔石原石・宝珠',[magicCoreId(node.rank),jewelId(materialASite(node.id).jewel)]],
      ['刻印石',magicSiteImprints(node.id)],
    ].map(([title,ids])=>[title,[...new Set(ids)].filter(id=>data.materials.has(id))]).filter(([,ids])=>ids.length);
    const actual=byClass(panel,'fixed-loot-material-group');
    assert.deepEqual(actual.map(g=>g.attrs['aria-label']),groups.map(([title])=>title));
    for(const [index,[,ids]] of groups.entries()){
      const tiles=byClass(actual[index],'fixed-loot-material');
      assert.deepEqual(tiles.map(n=>n.attrs['data-material-id']),ids);
      for(const tile of tiles){
        assert.equal(tile.textContent,data.materials.get(tile.attrs['data-material-id']).name);
        assert.equal(tile.all().filter(n=>n.attrs['data-item-icon']).length,1);
      }
    }
  }
  assert.equal(fixedSiteLootView(data,'invalid_site'),null);
});

test('戦利品図鑑も購入済み地点に同じカードを表示し、遷移・空表示を維持する',t=>{
  dom(t);
  const game=createNewGame(data,defaultPartySpecs(data));
  game.worldJourney.seen=nodes.map(n=>n.key);
  game.habitatPurchases=[];
  assert.match(fixedLootCatalogView(data,game,{},()=>{}).textContent,/購入済みのダンジョン情報がありません/);
  const id=nodes[0].id;
  game.habitatPurchases=[id];
  let selected=null;
  const catalog=fixedLootCatalogView(data,game,{},value=>selected=value);
  const cards=byClass(catalog,'fixed-loot-panel');
  assert.equal(cards.length,1);
  assert.equal(cards[0].textContent,fixedSiteLootView(data,id).textContent);
  catalog.all().find(n=>n.tag==='button').events.click();
  assert.equal(selected,id);
});

test('creation profile: all sites omit obsolete direct-gear rates, known sources and acquired legend only',async t=>{
  dom(t);
  const {loadLiveData}=await import('../verification/difficulty-design/live-data.mjs');
  const {LEGEND_DROPS}=await import('../js/boss-crafting-v1-data.js');
  const {CRAFT_DROP_ROWS}=await import('../js/crafting-loot-v1-data.js');
  const {materialCatalogRows}=await import('../js/ui/material-catalog-view.js');
  const {fixedStockRows}=await import('../js/ui/new-equipment-view.js');
  const staged=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true});
  const game=createNewGame(staged,defaultPartySpecs(staged));
  const sites=staged.worldRoutes.nodes.filter(n=>!n.pending);
  for(const site of sites){
    const view=fixedSiteLootView(staged,site.id,game);
    assert.ok(view);
    assert.match(view.textContent,/装備は工房で制作/);
    assert.doesNotMatch(view.textContent,/装備優遇|同★装備の種類別割合|品質/);
    assert.equal(byClass(view,'fixed-loot-rate').length,0);
    assert.ok(!view.all().some(n=>n.attrs['data-material-id']?.startsWith('craft_legend_')));
  }
  const legend=LEGEND_DROPS[0],site=sites.find(n=>n.id===legend.sites[0]);
  const [enemy,star,common,rare]=CRAFT_DROP_ROWS.find(r=>r[0]===legend.source_enemy_id&&r[1]===site.rank);
  game.worldJourney.seen=[site.key];game.habitatPurchases=[site.id];
  game.catalog.monsters=[enemy];game.catalog.defeats={[enemy]:4};game.catalog.encounterSites={[enemy]:{[site.id]:[legend.fixed_floor]}};
  const ids=()=>fixedSiteLootView(staged,site.id,game).all().map(n=>n.attrs['data-material-id']).filter(Boolean);
  assert.ok(!ids().includes(common)&&!ids().includes(rare)&&!ids().includes(legend.id));
  game.catalog.defeats[enemy]=5;
  assert.ok(ids().includes(common)&&ids().includes(rare)&&!ids().includes(legend.id));
  assert.ok(!materialCatalogRows(staged,game).some(r=>r.id===legend.id));
  game.storage.materials={[legend.id]:1,[common]:1,[rare]:1};
  assert.ok(ids().includes(legend.id));
  const rows=materialCatalogRows(staged,game);
  assert.equal(rows.find(r=>r.id===legend.id).kind,'レジェンド素材');
  assert.ok(rows.find(r=>r.id===legend.id).sources.some(s=>s.siteId===site.id));
  const stock=fixedStockRows(staged,game).materials;
  assert.equal(stock.find(r=>r.id==='material:'+legend.id).category,'legend');
  assert.equal(stock.find(r=>r.id==='material:'+common).category,'craft-common');
  assert.ok(['craft-rare','unique'].includes(stock.find(r=>r.id==='material:'+rare).category));
  game.discoveredMaterials[legend.id]=true;delete game.storage.materials[legend.id];
  assert.ok(ids().includes(legend.id));
  game.catalog.encounterSites={};game.habitatPurchases=[];
  assert.ok(!ids().includes(legend.id));
  assert.ok(materialCatalogRows(staged,game).find(r=>r.id===legend.id).collected);
});
