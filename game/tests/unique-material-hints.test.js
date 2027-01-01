import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {MAGIC_STONE_UNIQUE_MATERIALS as sources} from '../js/magic-stone-unique-data.js';
import {catalogMonsters} from '../js/monster-catalog.js';
import {siteUniqueMaterialHint,siteUniqueMaterialPanel,monsterUniqueDropHint} from '../js/ui/unique-material-hints.js';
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
test('全123地点で固有素材の匿名件数を正本と照合。未発見は非表示、記録を変更しない',()=>{
  const g=fresh(),before=structuredClone(g);
  const hidden=nodes.find(n=>!g.worldJourney.seen.includes(n.key));
  assert.equal(siteUniqueMaterialHint(data,g,hidden.id),null);
  assert.deepEqual(g,before);
  g.worldJourney.seen=nodes.map(n=>n.key);
  let placements=0;
  for(const n of nodes){
    const total=sources.filter(s=>s.sites.includes(n.id)).length;
    const hint=siteUniqueMaterialHint(data,g,n.id);
    assert.deepEqual(hint,{total,unknown:total,known:[]},n.id);
    placements+=total;
  }
  assert.equal(placements,417);
});
test('4体→5体、地点での遭遇/購入、所持済み・未入手を区別し、未発見地点の名前を漏らさない',()=>{
  const g=fresh();visit(g,site);
  knowledge(g,4,true);
  g.storage.materials[source.id]=1;
  assert.deepEqual(monsterUniqueDropHint(data,g,enemy),{status:'unknown'});
  assert.equal(siteUniqueMaterialHint(data,g,site.id).known.length,0);
  buy(g,site.id);
  assert.equal(siteUniqueMaterialHint(data,g,site.id).known.length,0);
  g.catalog.defeats[enemy.id]=5;
  assert.deepEqual(monsterUniqueDropHint(data,g,enemy),{status:'material',id:source.id,name:source.name,chance:source.chance});
  assert.deepEqual(monsterUniqueDropHint(data,g,noSource),{status:'none'});
  assert.deepEqual(siteUniqueMaterialHint(data,g,site.id).known,[{id:source.id,name:source.name,enemyName:enemy.name,chance:source.chance,owned:1}]);
  const second=nodes.find(n=>source.sites.includes(n.id)&&n.id!==site.id);
  assert.ok(second);
  g.worldJourney.seen=g.worldJourney.seen.filter(k=>k!==second.key);
  buy(g,second.id);
  assert.equal(siteUniqueMaterialHint(data,g,second.id),null);
  visit(g,second);
  assert.equal(siteUniqueMaterialHint(data,g,second.id).known.length,1);
  g.habitatPurchases=[];
  assert.equal(siteUniqueMaterialHint(data,g,second.id).known.length,0);
  assert.equal(siteUniqueMaterialHint(data,g,site.id).known.length,1);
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
test('出発カード・準備・ギルドで匿名件数と解放済みだけ表示。図鑑絞り込みとリンクを操作',t=>{
  dom(t);const g=fresh();visit(g,site);knowledge(g,4,true);
  const before=structuredClone(g);
  const hint=siteUniqueMaterialHint(data,g,site.id);
  const departure=createJourneyDeparture({data,game:g,selectedStone:data.worldRoutes.startStone,onStone(){},onDungeon(){}});
  assert.ok(departure.textContent.includes('固有素材 0/'+hint.total+'種判明'));
  assert.ok(!departure.textContent.includes(source.name));
  assert.ok(!siteUniqueMaterialPanel(data,g,site.id).textContent.includes(source.name));
  let guild=guildHabitatView(data,g,undefined,{dungeon:site.id,region:String(site.region)},()=>{});
  assert.ok(guild.textContent.includes('固有素材 0/'+hint.total+'種判明'));
  assert.ok(!guild.textContent.includes(source.name));
  assert.deepEqual(g,before);
  g.catalog.defeats[enemy.id]=5;buy(g,site.id);
  const panel=siteUniqueMaterialPanel(data,g,site.id);
  assert.ok(panel.textContent.includes(source.name));assert.ok(!panel.textContent.includes(unknownId.name));
  guild=guildHabitatView(data,g,undefined,{dungeon:site.id,region:String(site.region)},()=>{});
  assert.ok(guild.textContent.includes(source.name));
  assert.ok(guild.textContent.includes('固有素材あり'));
  assert.ok(!guild.textContent.includes(unknownId.name));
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
