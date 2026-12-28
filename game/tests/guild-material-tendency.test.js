import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {dropRefreshSiteInfo,showSiteDropRates} from '../js/ui/drop-refresh-catalog.js';
import {materialASite,jewelId,materialAActive} from '../js/material-economy-a.js';
import {STONE_V3} from '../js/adventure-stones-v3.js';
import {guildHabitatView} from '../js/ui/guild-habitat-view.js';

const currentData=await loadLiveData();
assert.ok(materialAActive(currentData),'published material economy');
const HIDDEN_DETAILS=/勝利時の抽選率・等級|詳しい抽選仕様|設計上の産地期待値|発見済みのダンジョン情報を購入できます|出現を保証するものではありません|踏破：装備40%/;

class MockNode{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.events[k]=v;}
  replaceChildren(...nodes){this.children=nodes;}
  focus(){}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
}
function dom(t){
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=MockNode;
  globalThis.document={createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
  t.after(()=>{globalThis.document=oldDoc;globalThis.Node=oldNode;});
}
const byClass=(root,cls)=>root.all().filter(n=>String(n.className??'').split(' ').includes(cls));

test('現行123地点：冒険素材は入手時の内訳のみを表示し、宝珠・共通素材を分ける',t=>{
  dom(t);
  const liveNodes=currentData.worldRoutes.nodes.filter(n=>!n.pending);
  assert.equal(liveNodes.length,123);
  for(const {id} of liveNodes){
    const profile=materialASite(id);
    const card=showSiteDropRates(dropRefreshSiteInfo(currentData,id),currentData);
    const material=byClass(card,'site-material-tendency')[0];
    assert.ok(material,id);
    assert.doesNotMatch(card.text,HIDDEN_DETAILS,id);
    assert.equal(card.all().filter(n=>n.tag==='details').length,0,id);
    assert.match(material.text,/割合は各素材種別の入手時の内訳/);
    const groups=byClass(material,'site-material-group');
    assert.equal(groups.length,2,id);
    for(const [i,pairs,names,suffix] of [[0,profile.equip,STONE_V3.equipNames,'の魔石'],[1,profile.imprint,STONE_V3.imprintNames,'の刻印石']]){
      const ordered=[...pairs].filter(([,w])=>w>0).sort((a,b)=>b[1]-a[1]);
      const sum=ordered.reduce((total,[,w])=>total+w,0);
      const rows=byClass(groups[i],'site-material-row');
      assert.deepEqual(rows.map(row=>row.attrs['data-material-family']),ordered.map(([k])=>k),id);
      assert.equal(byClass(groups[i],'is-primary').length,ordered.filter(([,w])=>w===ordered[0][1]).length);
      for(const [j,[key,weight]] of ordered.entries()){
        const row=rows[j], rate=100*weight/sum;
        assert.ok(row.text.includes(names[key]+suffix),id);
        const bar=row.all().find(n=>n.tag==='progress');
        assert.ok(Math.abs(bar.attrs.value-rate)<1e-9,id);
        assert.equal(bar.attrs.max,100);
      }
    }
    const jewel=jewelId(profile.jewel);
    const extras=byClass(material,'site-material-extra');
    assert.equal(extras.length,2,id);
    assert.equal(extras[0].attrs['data-material-id'],jewel);
    assert.ok(extras[0].text.includes(currentData.materials.get(jewel).name),id);
    assert.match(extras[1].text,/星運の魔晶石/);
  }
});

test('現行ダンジョン情報：購入後だけ冒険素材カードを表示し、データを書き換えない',t=>{
  dom(t);
  const id='map1_grassland',node=currentData.worldRoutes.nodes.find(n=>n.id===id);
  const g=createNewGame(currentData,defaultPartySpecs(currentData));
  g.worldJourney.seen=[node.key];g.habitatPurchases=[id];
  const before=structuredClone(g);
  const view=()=>guildHabitatView(currentData,g,undefined,{dungeon:id,region:String(node.region)},()=>{});
  const purchased=view();
  assert.doesNotMatch(purchased.text,HIDDEN_DETAILS);
  assert.equal(byClass(purchased,'site-material-tendency').length,1);
  assert.deepEqual(g,before);
  g.habitatPurchases=[];
  const locked=view();
  assert.doesNotMatch(locked.text,HIDDEN_DETAILS);
  assert.equal(byClass(locked,'site-material-tendency').length,0);
});
