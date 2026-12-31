import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {fixedSiteLootView,fixedLootCatalogView} from '../js/ui/fixed-loot-view.js';
import {fixedDropDistribution,FIXED_UPPER_STAR_CHANCE} from '../js/fixed-equipment-drops.js';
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

test('全公開地点の装備割合・優遇・品質・素材候補を変更せずカード化する',t=>{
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
    const quality=byClass(panel,'fixed-loot-quality')[0].textContent;
    assert.match(quality,/\+0〜\+3/);
    assert.equal(quality.includes('次の★の装備'),node.rank<12);
    if(node.rank<12)assert.ok(quality.includes(percent(FIXED_UPPER_STAR_CHANCE)));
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
