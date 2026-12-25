import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {createJourneyDeparture} from '../js/ui/world-journey-view.js';
import {guildHabitatView} from '../js/ui/guild-habitat-view.js';
import {worldDestinationInfo} from '../js/world-journey.js';

const data=await loadLiveData();
const page=name=>readFileSync(new URL('../js/pages/'+name+'-page.js',import.meta.url),'utf8');

test('パーティー画面に廃止された日付を参照する表示がなく、出発と出口の空の日数欄も描画しない',()=>{
  assert.equal(data.seasonCalendarRetired,true);
  assert.doesNotMatch(page('party'),/\b(?:g|game)\.day\b|日目/);
  assert.match(page('dungeon'),/detail \? el\('small', \{\}, detail\) : null/);
  assert.match(page('dungeon'),/detail \? el\('p', \{\}, detail\) : null/);
  for(const node of data.worldRoutes.nodes)assert.equal(worldDestinationInfo(data,node),node.pending?'未公開':'');
});

test('公開123地点の地図・出発画面・購入済み生息情報に季節制限を表示しない',t=>{
  class TestNode{
    constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];this.attrs={};}
    append(...children){this.children.push(...children);}
    setAttribute(key,value){this.attrs[key]=value;}
    addEventListener(){}
    replaceChildren(...children){this.children=children;}
    get text(){return this.textContent+this.children.map(c=>c.text).join('');}
  }
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=TestNode;
  globalThis.document={createElement:tag=>new TestNode(tag),createElementNS:(_ns,tag)=>new TestNode(tag),createTextNode:text=>new TestNode('',String(text))};
  t.after(()=>{globalThis.document=oldDoc;globalThis.Node=oldNode;});
  const g=createNewGame(data,defaultPartySpecs(data));
  const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
  assert.equal(nodes.length,123);
  g.worldJourney.seen=nodes.map(n=>n.key);
  g.worldJourney.visited=[...g.worldJourney.seen];
  g.worldJourney.stones=data.worldRoutes.stones.map(s=>s.id);
  g.worldJourney.exits=nodes.flatMap(n=>n.exits.map(e=>n.key+':'+e.direction));
  g.habitatPurchases=nodes.map(n=>n.id);
  g.catalog={monsters:[...data.monsters.keys()]};
  const noSeason=/対象季節|季節外|通年|[春夏秋冬]のみ|所要日数|undefined日目/;
  for(const stone of data.worldRoutes.stones){
    const rendered=createJourneyDeparture({data,game:g,selectedStone:stone.id,onStone(){},onDungeon(){}});
    assert.doesNotMatch(rendered.text,noSeason,stone.id);
  }
  for(const n of nodes){
    const rendered=guildHabitatView(data,g,undefined,{dungeon:n.id,region:String(n.region??1)},()=>{});
    assert.match(rendered.text,/購入済み。出現を保証するものではありません。/);
    assert.match(rendered.text,/出やすい装備：.*エンチャント傾向.*主テーマ.+副テーマ.+/,n.id);
    assert.doesNotMatch(rendered.text,noSeason,n.id);
  }
  g.habitatPurchases=[];
  const n=nodes[0];
  const locked=guildHabitatView(data,g,undefined,{dungeon:n.id,region:String(n.region??1)},()=>{});
  assert.doesNotMatch(locked.text,/出やすい装備：|エンチャント傾向|共通装備の内訳/);
});
