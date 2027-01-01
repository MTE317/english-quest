import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {recordStoredMaterials,consumeMaterials} from '../js/temple.js';
import {MAGIC_STONE_UNIQUE_MATERIALS as sources} from '../js/magic-stone-unique-data.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {siteUncollectedMaterials,siteUniqueMaterialPanel,siteUniqueMaterialSummary,monsterUniqueDropHint} from '../js/ui/unique-material-hints.js';
import {materialCatalogRows,filterMaterialCatalog,materialCatalogView} from '../js/ui/material-catalog-view.js';
import {monsterCatalogView} from '../js/ui/monster-catalog-view.js';
import {guildHabitatView} from '../js/ui/guild-habitat-view.js';
import {createJourneyDeparture} from '../js/ui/world-journey-view.js';

const data=await loadPublicGameData();
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const source=sources.find(row=>row.enemyId==='slime');
const site=nodes.find(n=>n.id==='map1_grassland');
const enemy=data.monsters.get(source.enemyId);
const noSource=catalogMonsters(data).find(m=>!m.arenaOnly&&!m.isRare&&!sources.some(s=>s.enemyId===m.id));
const unknownId=sources.find(s=>s.sites.includes(site.id)&&s.enemyId!==source.enemyId);
const buy=(g,id)=>{g.habitatPurchases=[...new Set([...(g.habitatPurchases??[]),id])];};
const visit=(g,n)=>{g.worldJourney.seen=[...new Set([...g.worldJourney.seen,n.key])];};
function knowledge(g,count,observed=false){
  g.catalog.monsters=[enemy.id,noSource.id];
  g.catalog.defeats={[enemy.id]:count,[noSource.id]:5};
  g.catalog.encounterSites=observed?{[enemy.id]:{[site.id]:[1]}}:{};
}
class TestNode{
  constructor(tag,text=''){this.tag=tag;this.text=text;this.children=[];this.attrs={};this.events={};}
  append(...c){this.children.push(...c);}
  replaceChildren(...c){this.children=c;}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  focus(){}
  get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
  set textContent(v){this.text=v;this.children=[];}
  all(){return [this,...this.children.flatMap(c=>c.all())];}
}
function dom(t){
  const old={document:globalThis.document,Node:globalThis.Node};
  globalThis.Node=TestNode;
  globalThis.document={createElement:t=>new TestNode(t),createElementNS:(_,t)=>new TestNode(t),createTextNode:t=>new TestNode('',String(t))};
  t.after(()=>Object.assign(globalThis,old));
}
test('全123地点を照合し、未発見・未解放では一切表示しない。全解放でも返すのは未入手素材だけ',()=>{
  const g=fresh(),before=structuredClone(g);
  const hidden=nodes.find(n=>!g.worldJourney.seen.includes(n.key));
  assert.deepEqual(siteUncollectedMaterials(data,g,hidden.id),[]);
  assert.deepEqual(g,before);
  g.worldJourney.seen=nodes.map(n=>n.key);
  for(const n of nodes)assert.deepEqual(siteUncollectedMaterials(data,g,n.id),[],n.id);
  g.catalog.monsters=sources.map(s=>s.enemyId);
  g.catalog.defeats=Object.fromEntries(sources.map(s=>[s.enemyId,5]));
  g.habitatPurchases=nodes.map(n=>n.id);
  let placements=0;
  const unlockedBefore=structuredClone(g);
  for(const n of nodes){
    const rows=siteUncollectedMaterials(data,g,n.id);
    assert.deepEqual(rows.map(r=>r.id).sort(),sources.filter(s=>s.sites.includes(n.id)).map(s=>s.id).sort(),n.id);
    for(const row of rows)assert.deepEqual(Object.keys(row).sort(),['chance','enemyName','id','name']);
    placements+=rows.length;
  }
  assert.equal(placements,417);
  assert.deepEqual(g,unlockedBefore);
  g.discoveredMaterials=Object.fromEntries(sources.map(s=>[s.id,true]));
  for(const n of nodes)assert.deepEqual(siteUncollectedMaterials(data,g,n.id),[],n.id);
});
test('4体→5体、遭遇/購入済み地点のみ。所持または入手履歴で消え、使い切っても再表示しない',()=>{
  const g=fresh();visit(g,site);
  knowledge(g,4,true);
  assert.deepEqual(monsterUniqueDropHint(data,g,enemy),{status:'unknown'});
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id),[]);
  buy(g,site.id);
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id),[]);
  g.catalog.defeats[enemy.id]=5;
  assert.deepEqual(monsterUniqueDropHint(data,g,enemy),{status:'material',id:source.id,name:source.name,chance:source.chance});
  assert.deepEqual(monsterUniqueDropHint(data,g,noSource),{status:'none'});
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id),[{id:source.id,name:source.name,enemyName:enemy.name,chance:source.chance}]);
  const second=nodes.find(n=>source.sites.includes(n.id)&&n.id!==site.id);
  assert.ok(second);
  g.worldJourney.seen=g.worldJourney.seen.filter(k=>k!==second.key);
  buy(g,second.id);
  assert.deepEqual(siteUncollectedMaterials(data,g,second.id),[]);
  visit(g,second);
  assert.equal(siteUncollectedMaterials(data,g,second.id).length,1);
  g.habitatPurchases=[];
  assert.deepEqual(siteUncollectedMaterials(data,g,second.id),[]);
  assert.equal(siteUncollectedMaterials(data,g,site.id).length,1);
  buy(g,second.id);
  g.storage.materials[source.id]=1;
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id),[]);
  assert.deepEqual(siteUncollectedMaterials(data,g,second.id),[]);
  recordStoredMaterials(g);
  consumeMaterials(g,{[source.id]:1});
  assert.equal(g.storage.materials[source.id],undefined);
  assert.equal(g.discoveredMaterials[source.id],true);
  // JSON round trip models saved acquisition history, even at zero stock.
  const reloaded=JSON.parse(JSON.stringify(g));
  assert.deepEqual(siteUncollectedMaterials(data,reloaded,site.id),[]);
  assert.deepEqual(siteUncollectedMaterials(data,reloaded,second.id),[]);
});
test('同じ地点に複数の固有素材がある場合、入手済みだけを除外する',()=>{
  const g=fresh();visit(g,site);buy(g,site.id);knowledge(g,5);
  g.catalog.monsters.push(unknownId.enemyId);
  g.catalog.defeats[unknownId.enemyId]=5;
  assert.equal(siteUncollectedMaterials(data,g,site.id).length,2);
  g.discoveredMaterials[source.id]=true;
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id).map(r=>r.id),[unknownId.id]);
  g.discoveredMaterials[unknownId.id]=true;
  assert.deepEqual(siteUncollectedMaterials(data,g,site.id),[]);
});
test('素材図鑑は5体討伐で素材名・敵名を表示し、地点未確認でも検索できる',()=>{
  const g=fresh();visit(g,site);knowledge(g,4);
  assert.equal(materialCatalogRows(data,g).find(r=>r.id===source.id),undefined);
  g.catalog.defeats[enemy.id]=5;
  const rows=materialCatalogRows(data,g),row=rows.find(r=>r.id===source.id);
  assert.equal(row.collected,false);assert.deepEqual(row.sources,[]);
  assert.deepEqual(row.dropMonster,{id:enemy.id,name:enemy.name,chance:source.chance});
  assert.ok(row.regions.length);
  assert.deepEqual(filterMaterialCatalog(rows,{query:source.name}).map(r=>r.id),[source.id]);
  assert.ok(filterMaterialCatalog(rows,{query:enemy.name}).some(r=>r.id===source.id));
  assert.equal(filterMaterialCatalog(rows,{query:unknownId.name}).length,0);
  buy(g,site.id);
  assert.ok(filterMaterialCatalog(materialCatalogRows(data,g),{query:site.name}).some(r=>r.id===source.id));
});
test('出発カード・準備・ギルドは未入手素材のみ表示し、未解放・入手済みは欄ごと非表示。図鑑操作も維持',t=>{
  dom(t);const g=fresh();visit(g,site);knowledge(g,4,true);
  const before=structuredClone(g);
  const departure=()=>createJourneyDeparture({data,game:g,selectedStone:data.worldRoutes.startStone,onStone(){},onDungeon(){}});
  const guild=()=>guildHabitatView(data,g,undefined,{dungeon:site.id,region:String(site.region)},()=>{});
  const noTotals=tree=>assert.doesNotMatch(tree.textContent,/固有素材\s+\d+\/\d+種判明|未確認\s+\d+種|固有素材 なし|全素材入手済み/);
  assert.equal(siteUniqueMaterialSummary(data,g,site.id),null);
  assert.equal(siteUniqueMaterialPanel(data,g,site.id),null);
  assert.ok(!departure().textContent.includes('未入手素材'));
  assert.ok(!guild().textContent.includes('未入手素材'));
  assert.ok(!guild().textContent.includes(source.name));
  noTotals(departure());noTotals(guild());
  assert.deepEqual(g,before);
  g.catalog.defeats[enemy.id]=5;
  const panel=siteUniqueMaterialPanel(data,g,site.id);
  assert.ok(panel.textContent.includes('未入手素材'));
  assert.ok(panel.textContent.includes(source.name));assert.ok(!panel.textContent.includes(unknownId.name));
  noTotals(panel);
  const card=departure().all().find(n=>n.className==='atlas-destination'&&n.textContent.includes(site.name));
  const status=card.all().find(n=>n.className==='journey-destination-statuses');
  assert.ok(status);
  assert.equal(status.children[0].className,'journey-discovery-status');
  assert.equal(status.children[1].className,'journey-discovery-status unique-source-summary');
  assert.equal(status.children[1].textContent,'未入手素材');
  assert.ok(!card.textContent.includes(source.name));
  noTotals(card);
  assert.ok(guild().textContent.includes(source.name));
  buy(g,site.id);
  assert.ok(guild().textContent.includes('未入手素材'));
  assert.ok(guild().textContent.includes('固有素材あり'));
  assert.ok(!guild().textContent.includes(unknownId.name));
  noTotals(guild());
  g.discoveredMaterials[source.id]=true;
  assert.equal(siteUniqueMaterialSummary(data,g,site.id),null);
  assert.equal(siteUniqueMaterialPanel(data,g,site.id),null);
  assert.ok(!departure().textContent.includes('未入手素材'));
  assert.ok(!guild().textContent.includes('未入手素材'));
  assert.ok(guild().textContent.includes('固有素材あり'));
  noTotals(departure());noTotals(guild());
  const state={uniqueDrop:'material'},book=monsterCatalogView(data,g,state);
  const slots=()=>book.all().filter(n=>n.className==='shop-slot');
  assert.equal(slots().length,1);assert.ok(slots()[0].textContent.includes(enemy.name));
  const filter=book.all().find(n=>n.tag==='select'&&n.children.some(c=>c.textContent==='固有素材あり'));
  assert.ok(filter);assert.equal(filter.attrs['aria-label'],'固有素材');filter.events.change({target:{value:'none'}});
  assert.equal(slots().length,1);assert.ok(slots()[0].textContent.includes(noSource.name));
  let linked;
  const materials=materialCatalogView(data,g,{query:source.name,selected:source.id},()=>{},id=>{linked=id;});
  const link=materials.all().find(n=>n.tag==='button'&&n.textContent==='モンスター図鑑で見る');
  assert.ok(link);link.events.click();assert.equal(linked,enemy.id);
  const input=materials.all().find(n=>n.attrs.type==='search');
  input.events.input({target:{value:unknownId.name}});
  assert.ok(!materials.textContent.includes(unknownId.name));
});
