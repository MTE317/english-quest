import test from 'node:test';
import assert from 'node:assert/strict';
import { dungeonDiscoveries, createDungeonDiscoveries } from '../js/ui/dungeon-discovery.js';
import { readFileSync } from 'node:fs';

const data={worldRoutes:{
  nodes:[{key:'01',id:'map1_grassland',name:'草原'},{key:'08',id:'map1_highway',name:'古い街道'},
    {key:'10',id:'map2_sluice_ruins',name:'水門の遺跡'}],
  stones:[{id:'map_stone_2',regionName:'ヴェルデン地方',entries:['10']}],
}};
const run={state:'cleared',cleared:true,worldDiscoveries:[{key:'08'},{stoneId:'map_stone_2'}]};
test('踏破結果の複数発見・地域名と入口画像を表示し、戦闘中・途中・発見ゼロでは表示しない',()=>{
  const cards=dungeonDiscoveries(data,run);
  assert.equal(cards.length,2);
  assert.equal(cards[0].title,'「古い街道」を発見した！');
  assert.equal(cards[0].image,'art/map1-highway.webp');
  assert.equal(cards[1].title,'新たな地域「ヴェルデン地方」を発見した！');
  assert.equal(cards[1].entry,'水門の遺跡');
  for(const patch of [{state:'ready'},{battle:{}},{cleared:false},{worldDiscoveries:[]}])
    assert.deepEqual(dungeonDiscoveries(data,{...run,...patch}),[]);
});
test('発見カードは見出しと画像を表示し、未購入の★や階層を公開しない',()=>{
  const oldDocument=globalThis.document,oldNode=globalThis.Node;
  class StubNode{
    constructor(tag,text){this.tag=tag;this.text=text;this.children=[];this.attrs={};}
    setAttribute(key,value){this.attrs[key]=value;}
    append(child){this.children.push(child);}
  }
  globalThis.Node=StubNode;
  globalThis.document={createElement:tag=>new StubNode(tag),createTextNode:text=>new StubNode('#text',text)};
  try{
    const view=createDungeonDiscoveries(data,run);
    assert.equal(view.attrs.role,'status');
    assert.equal(view.children.length,2);
    assert.deepEqual(view.children[0].children.map(x=>x.tag),['h3','img']);
    assert.equal(view.children[0].children[1].attrs.src,'art/map1-highway.webp');
    assert.equal(createDungeonDiscoveries(data,{...run,worldDiscoveries:[]}),null);
  }finally{globalThis.document=oldDocument;globalThis.Node=oldNode;}
});
test('公開画面の踏破結果は町への帰還と発見カードだけで、方向選択しない',()=>{
  const source=readFileSync(new URL('../js/pages/dungeon-page.js',import.meta.url),'utf8');
  assert.match(source,/primaryActions = clearedActions\(run\)/);
  assert.match(source,/createDungeonDiscoveries\(data, run\)/);
  assert.doesNotMatch(source,/travelWorldExit|enterWorldFrontier|journey-exits/);
});
