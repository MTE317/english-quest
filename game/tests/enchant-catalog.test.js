import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADVENTURE_DESIGN_V4 as design } from '../js/adventure-design-v4-data.js';
import { enchantCatalogRows, enchantCatalogRanges, enchantCatalogNotes, enchantCatalogMaterials, enchantCatalogSites } from '../js/enchant-catalog.js';
import { RARITY_FIRST_IDS } from '../js/rarity-first.js';
import { sampleAffixV4 } from '../js/affix-design-v4.js';
import { materialIconKey, MATERIAL_SPRITES } from '../js/ui/item-icons.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { lootCatalogRows } from '../js/ui/loot-catalog-view.js';
import { enchantCatalogView } from '../js/ui/enchant-catalog-view.js';

const data=await loadLiveData();
const rows=enchantCatalogRows(data);
test('全43系統・144種類が公開され、全★・全レアリティの範囲、刻印石、説明が存在する',()=>{
  assert.equal(rows.length,144);
  assert.equal(new Set(rows.map(r=>r.family)).size,43);
  assert.deepEqual(rows.map(r=>r.id),Object.keys(design.targets));
  for(const row of rows){
    assert.ok(row.label&&row.description&&row.slots.length,row.id);
    assert.equal(enchantCatalogMaterials(data,row).length,3,row.id);
    assert.ok(enchantCatalogMaterials(data,row).every(m=>MATERIAL_SPRITES.includes(materialIconKey(m))),row.id);
    assert.ok(enchantCatalogNotes(data,row).every(Boolean),row.id);
    for(let star=1;star<=12;star++){
      const ranges=enchantCatalogRanges(data,row,star);
      assert.equal(ranges.length,row.family==='ELEMENT'?1:7,row.id);
      for(const range of ranges)assert.ok(range.values.every(v=>v.amount&&!v.amount.includes('NaN')),row.id);
    }
  }
});

test('実際の基礎ステータス、両手属性追加、装飾品の状態異常発生率を表示する',()=>{
  const find=id=>rows.find(r=>r.id===id);
  const str=find('STR');
  assert.equal(enchantCatalogRanges(data,str,1)[0].values[0].amount,'+2 ～ +4');
  assert.equal(enchantCatalogRanges(data,str,12)[6].values[0].amount,
    '+'+sampleAffixV4({slot:'weapon',star:12},'STR',RARITY_FIRST_IDS[6],()=>0)+' ～ +'+sampleAffixV4({slot:'weapon',star:12},'STR',RARITY_FIRST_IDS[6],()=>1-Number.EPSILON));
  assert.deepEqual(enchantCatalogRanges(data,find('ELEMENT:fire'),12)[0].values,
    [{label:'片手武器',amount:'+8%'},{label:'両手武器',amount:'+12%'}]);
  const status=enchantCatalogRanges(data,find('STATUS_ON_HIT:poison'),1)[0].values;
  assert.equal(status.length,2);
  assert.notEqual(status[0].amount,status[1].amount);
  assert.ok(enchantCatalogNotes(data,find('TYPE_RES:beast')).join('').includes('40%'));
});

test('発見・購入・公開の境界を既存の戦利品図鑑と共有し、同★同系統だけを表示する',()=>{
  const g=createNewGame(data,defaultPartySpecs(data));
  const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
  const bought=nodes.find(n=>n.id==='map1_grassland');
  const unbought=nodes.find(n=>n.id==='map1_highway');
  g.worldJourney.seen=[bought.key,unbought.key];
  g.habitatPurchases=[bought.id,'map4_scorching_ascent','invalid_site'];
  const before=structuredClone(g);
  const sites=lootCatalogRows(data,g);
  assert.deepEqual(sites.map(s=>s.id),[bought.id]);
  assert.ok(rows.some(entry=>enchantCatalogSites(sites,entry,sites[0].info.star).length===1));
  for(const entry of rows)for(let star=1;star<=12;star++){
    const matching=enchantCatalogSites(sites,entry,star);
    assert.ok(matching.every(s=>s.id===bought.id&&s.info.star===star&&s.info.tendency.primaryKey==='family:'+entry.theme));
  }
  assert.deepEqual(g,before);
});

class MockNode{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k];}
  addEventListener(k,v){this.events[k]=v;}
  replaceChildren(...nodes){this.children=nodes;}
  focus(){}
  get text(){return this.textContent+this.children.map(n=>n.text).join('');}
  all(){return [this,...this.children.flatMap(n=>n.all())];}
}
test('カテゴリ・系統・★を切り替えられ、セーブを変更しない',t=>{
  const oldDoc=globalThis.document,oldNode=globalThis.Node;
  globalThis.Node=MockNode;
  globalThis.document={createElement:tag=>new MockNode(tag),createTextNode:text=>new MockNode('',String(text))};
  t.after(()=>{globalThis.document=oldDoc;globalThis.Node=oldNode;});
  const g=createNewGame(data,defaultPartySpecs(data)),before=structuredClone(g),state={};
  const view=enchantCatalogView(data,g,state,()=>{});
  const find=(key,value)=>view.all().find(n=>n.attrs[key]===value);
  assert.equal(state.theme,'P');
  find('data-theme','T').events.click();
  assert.equal(state.theme,'T');
  find('aria-label','系統').events.change({target:{value:'STATUS_ON_HIT'}});
  assert.equal(state.family,'STATUS_ON_HIT');
  find('data-enchant','STATUS_ON_HIT:poison').events.click();
  find('aria-label','装備の★').events.change({target:{value:'12'}});
  assert.equal(state.selected,'STATUS_ON_HIT:poison');
  assert.equal(state.star,12);
  assert.match(view.text,/対応する刻印石/);
  assert.deepEqual(g,before);
  const town=readFileSync(new URL('../js/pages/town-page.js',import.meta.url),'utf8');
  assert.doesNotMatch(town,/enchantCatalogView\(/);
  assert.match(town,/magicStoneCatalogView\(data,session,enchantCatalogSelection\)/);
});
