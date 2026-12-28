import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {lootCatalogRows,lootCatalogThemeOptions,filterLootCatalogRows,lootCatalogView} from '../js/ui/loot-catalog-view.js';
import {dropRefreshSiteInfo,showSiteDropRates,lootThemeArt,lootThemeChip} from '../js/ui/drop-refresh-catalog.js';
import {materialASite,jewelId} from '../js/material-economy-a.js';
import {STONE_V3} from '../js/adventure-stones-v3.js';
import {guildHabitatView} from '../js/ui/guild-habitat-view.js';

const data=await loadLiveData({adventureV4:false}), nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const currentData=await loadLiveData();
const HIDDEN_DETAILS=/勝利時の抽選率・等級|詳しい抽選仕様|設計上の産地期待値|発見済みのダンジョン情報を購入できます|出現を保証するものではありません|踏破：装備40%/;
const purchased=['map1_grassland','map1_highway','map4_scorching_ascent'];
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const gameWith=ids=>{
  const g=fresh();
  g.worldJourney.seen=nodes.map(n=>n.key);
  g.habitatPurchases=ids;
  return g;
};

test('戦利品図鑑は発見済み・購入済み・公開済みの地点だけを返し、テーマ選択肢も漏らさない',()=>{
  const g=gameWith([...purchased,'invalid_site']);
  const before=structuredClone(g);
  const rows=lootCatalogRows(data,g);
  assert.deepEqual(new Set(rows.map(r=>r.id)),new Set(purchased));
  const themes=lootCatalogThemeOptions(rows).flatMap(group=>group.options);
  assert.deepEqual(new Set(themes.map(o=>o.value)),new Set(['element:wind','element:ice','element:fire','species:humanoid','status:burn']));
  assert.deepEqual(g,before);
  g.worldJourney.seen=nodes.filter(n=>n.id!=='map4_scorching_ascent').map(n=>n.key);
  assert.equal(lootCatalogRows(data,g).length,2);
  assert.ok(!lootCatalogThemeOptions(lootCatalogRows(data,g)).flatMap(p=>p.options).some(t=>t.value==='status:burn'));
  assert.deepEqual(lootCatalogRows(data,fresh()),[]);
});

test('全123地点の★12までの購入済み検索結果・部位率・主副テーマを現行ランタイムと照合',()=>{
  const g=gameWith(nodes.map(n=>n.id));
  const rows=lootCatalogRows(data,g);
  assert.equal(rows.length,123);
  assert.equal(new Set(rows.map(r=>r.info.star)).size,12);
  for(const row of rows) {
    assert.deepEqual(row.info,dropRefreshSiteInfo(data,row.id));
    const match=filterLootCatalogRows(rows,{star:String(row.info.star),theme:row.info.tendency.primaryKey,
      category:row.info.tendency.categoryKey??'none'});
    assert.ok(match.includes(row),row.id);
    assert.ok(match.every(r=>r.info.star===row.info.star));
    assert.ok(Math.abs(row.info.categories.reduce((n,c)=>n+c.rate,0)-1)<1e-10);
  }
  const theme='element:fire',matches=filterLootCatalogRows(rows,{theme});
  const firstSecondary=matches.findIndex(r=>r.info.tendency.primaryKey!==theme);
  if(firstSecondary>=0)assert.ok(matches.slice(firstSecondary).every(r=>r.info.tendency.secondaryKey===theme));
  assert.deepEqual(filterLootCatalogRows(lootCatalogRows(data,gameWith(purchased)),{star:'1',category:'weapon',theme}),[]);
});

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

test('購入済みの検索・詳細展開・生息情報への移動・空表示が動作し、ゲームを更新しない',t=>{
  dom(t);
  const g=gameWith(purchased),before=structuredClone(g),state={};let target;
  const view=lootCatalogView(data,g,state,id=>target=id);
  assert.equal(byClass(view,'loot-catalog-result').length,3);
  assert.doesNotMatch(view.text,/街道の井戸|暗闇|全123地点/);
  const control=label=>view.all().find(n=>n.attrs['aria-label']===label&&n.tag==='select');
  control('装備傾向').events.change({target:{value:'weapon'}});
  control('エンチャント傾向').events.change({target:{value:'element:fire'}});
  assert.equal(byClass(view,'loot-catalog-result').length,1);
  assert.match(byClass(view,'loot-catalog-result')[0].text,/灼熱の登山道.*武器 50%.*炎.*火傷/);
  byClass(view,'loot-catalog-result-button')[0].events.click();
  const card=byClass(view,'site-loot-card')[0];
  assert.ok(card);
  assert.equal(card.all().filter(n=>n.tag==='progress').length,5);
  assert.equal(byClass(card,'is-favored').length,1);
  assert.doesNotMatch(card.text,HIDDEN_DETAILS);
  assert.equal(card.all().filter(n=>n.tag==='details').length,0);
  byClass(view,'loot-catalog-habitat-link')[0].events.click();
  assert.equal(target,'map4_scorching_ascent');
  control('装備の★').events.change({target:{value:'1'}});
  assert.equal(byClass(view,'loot-catalog-result').length,0);
  assert.match(view.text,/条件に一致する購入済み地点はありません/);
  assert.deepEqual(g,before);
  const blank=lootCatalogView(data,fresh(),{},id=>target=id);
  assert.match(blank.text,/購入済みのダンジョン情報がありません/);
  assert.equal(blank.all().filter(n=>n.tag==='select').length,0);
});

test('生息情報と戦利品図鑑の詳細カードは同じ値を表示し、未購入は傾向なし',t=>{
  dom(t);
  const g=gameWith(purchased), id='map4_scorching_ascent',node=nodes.find(n=>n.id===id);
  const view=guildHabitatView(data,g,undefined,{dungeon:id,region:String(node.region??1)},()=>{});
  const card=byClass(view,'site-loot-card')[0];
  assert.equal(card.text,showSiteDropRates(dropRefreshSiteInfo(data,id),data).text);
  assert.ok(view.all().some(n=>n.tag==='h3'&&n.text==='ダンジョン情報'));
  assert.doesNotMatch(view.text,/ダンジョンの生息情報/);
  assert.doesNotMatch(view.text,HIDDEN_DETAILS);
  assert.deepEqual(byClass(card,'site-loot-theme-art').map(n=>n.attrs.src),
    byClass(showSiteDropRates(dropRefreshSiteInfo(data,id),data),'site-loot-theme-art').map(n=>n.attrs.src));
  assert.equal(card.all().filter(n=>n.tag==='progress').length,5);
  g.habitatPurchases=[];
  assert.equal(byClass(guildHabitatView(data,g,undefined,{dungeon:id,region:String(node.region??1)},()=>{}),'site-loot-card').length,0);
});

test('全マスターの属性・状態異常・種族・役割に固有の32pxドット絵を割り当て、全123地点の主副に画像を表示',t=>{
  dom(t);
  const themes=[
    ...[...data.elements.keys()].map(id=>'element:'+id),
    ...[...data.statusEffects.keys()].map(id=>'status:'+id),
    ...[...data.monsterTypes.keys()].map(id=>'species:'+id),
    ...['heal','speed','defPierce','resPierce','magicCut'].map(id=>'role:'+id),
  ];
  const paths=themes.map(lootThemeArt);
  assert.equal(new Set(paths).size,themes.length);
  for(const key of themes){
    const art=lootThemeArt(key);
    assert.notEqual(art,'effects/job-special',key);
    const png=readFileSync(new URL('../art/'+art+'.png',import.meta.url));
    assert.equal(png.subarray(1,4).toString(),'PNG',key);
    assert.equal(png.readUInt32BE(16),32,key);
    assert.equal(png.readUInt32BE(20),32,key);
    const chip=lootThemeChip(key,'効果名','主');
    const images=byClass(chip,'site-loot-theme-art');
    assert.equal(images.length,1,key);
    assert.equal(images[0].attrs['aria-hidden'],'true',key);
    assert.equal(images[0].attrs.alt,'',key);
    assert.match(images[0].attrs.src,/\.png$/);
    assert.equal(chip.text,'主効果名',key);
  }
  const active=new Set();
  for(const node of nodes){
    const info=dropRefreshSiteInfo(data,node.id);
    const keys=[info.tendency.primaryKey,info.tendency.secondaryKey];
    keys.forEach(key=>{assert.ok(themes.includes(key),node.id);active.add(key);});
    assert.equal(byClass(showSiteDropRates(info,data),'site-loot-theme-art').length,2,node.id);
  }
  assert.equal(active.size,52);
  assert.equal(lootThemeArt('unknown:future'),'effects/job-special');
});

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
