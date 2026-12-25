import test from 'node:test';
import assert from 'node:assert/strict';
import { dungeonDiscovery, createDungeonDiscovery } from '../js/ui/dungeon-discovery.js';
import { readFileSync } from 'node:fs';

test('ダンジョン初発見では名前と固有画像を使い、再訪・転移石・戦闘中は表示しない', () => {
  const run = {state:'ready',dungeonId:'map1_grassland',worldEntryNotice:'「草原」を発見した。'};
  assert.deepEqual(dungeonDiscovery(run), {name:'草原',title:'「草原」を発見した！',image:'art/map1-grassland.webp'});
  assert.equal(dungeonDiscovery({...run, dungeonId:'map20_void_core'}).image,'art/map20-void-core.webp');
  for (const patch of [
    {worldEntryNotice:'「草原」に到着した。'}, {worldEntryNotice:undefined},
    {worldFrontier:'map_stone_2'}, {battle:{}}, {state:'cleared'},
    {worldEntryNotice:'新たな地域「地方」を発見した！転移石へのワープを解放した。'},
  ]) assert.equal(dungeonDiscovery({...run,...patch}),null);
});

test('初発見カードは見出し、対応する画像、開示済みの階層だけを順に表示する', () => {
  const oldDocument=globalThis.document, oldNode=globalThis.Node;
  class StubNode {
    constructor(tag,text) {this.tag=tag;this.text=text;this.children=[];this.attrs={};}
    setAttribute(key,value) {this.attrs[key]=value;}
    append(child) {this.children.push(child);}
  }
  globalThis.Node=StubNode;
  globalThis.document={createElement:tag=>new StubNode(tag),createTextNode:text=>new StubNode('#text',text)};
  try {
    const run={state:'ready',dungeonId:'map1_old_road',worldEntryNotice:'「古い街道」を発見した。'};
    const card=createDungeonDiscovery(run,null);
    assert.equal(card.attrs.role,'status');
    assert.deepEqual(card.children.map(x=>x.tag),['h2','img']);
    assert.equal(card.children[0].children[0].text,'「古い街道」を発見した！');
    assert.equal(card.children[1].attrs.src,'art/map1-old-road.webp');
    assert.equal(card.children[1].attrs.alt,'古い街道の風景');
    assert.equal(createDungeonDiscovery(run,'1 / 2階').children[2].children[0].text,'1 / 2階');
    assert.equal(createDungeonDiscovery({...run,worldEntryNotice:undefined}),null);
  } finally {
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
    if(oldNode===undefined)delete globalThis.Node;else globalThis.Node=oldNode;
  }
});

test('戦闘間画面で発見カードを最上部に配置し、同じ通知を下に重複させない', () => {
  const source=readFileSync(new URL('../js/pages/dungeon-page.js',import.meta.url),'utf8');
  assert.match(source,/const head = \[\s*discovery \?\?/);
  assert.match(source,/run\.worldEntryNotice && !discovery \?/);
  assert.match(source,/class: 'ex-stack ex-field' \}, head, escaped, status/);
});
