import test from 'node:test';
import assert from 'node:assert/strict';
import { storageEntries,filterStorage,sortStorage,storagePage,STORAGE_PAGE_SIZE } from '../js/storage-list.js';
import { storageView } from '../js/ui/storage-view.js';
const data={
  rarityTable:[{id:'common',name:'コモン'},{id:'rare',name:'レア'}],
  equipment:new Map([['s',{id:'s',name:'鉄の剣',slot:'weapon',kind:'sword',star:1}],
    ['shield',{id:'shield',name:'鉄の盾',slot:'shield',kind:'shield',star:2,intrinsicEffects:{DEF:3}}],
    ['u',{id:'u',name:'月影',slot:'weapon',kind:'katana',star:3,unique:true}]]),
  weaponTypes:new Map([['sword',{name:'剣'}],['katana',{name:'刀'}]]),
  shieldTypes:new Map([['shield',{name:'盾'}]]),armorWeights:new Map(),
  materials:new Map([['m',{name:'素材',rank:1}]]),items:new Map([['i',{name:'道具'}]]),
};
const makeGame=(count=10000)=>({storage:{gear:Array.from({length:count},(_,i)=>({
  uid:i+1,id:i%3===0?'s':i%3===1?'shield':'u',rarity:i%2?'rare':'common',enh:i%5,affixes:{STR:i%8}
})),materials:{m:5}},items:{i:1},party:[{equip:{weapon:{uid:99999,id:'s'}}}]});
test('1万個の個体を複合条件で絞り込み、保存順・個体データを変更しない',()=>{
  const game=makeGame(),before=structuredClone(game),all=storageEntries(data,game,'gear');
  assert.equal(all.length,10000);
  const filtered=filterStorage(all,{star:'1',rarity:'rare',slot:'weapon',subtype:'sword',query:'鉄の剣'});
  assert.ok(filtered.length>0);
  assert.ok(filtered.every(e=>e.rank===1&&e.rarity==='rare'&&e.subtype==='sword'));
  assert.equal(filterStorage(all,{slot:'shield',subtype:'sword'}).length,0);
  const sorted=sortStorage(filtered,'enh_desc');
  assert.ok(sorted.every((e,i)=>!i||sorted[i-1].enhanced>=e.enhanced));
  assert.deepEqual(game,before);
});
test('全件を最大48件に分割し、重複・欠落なし。範囲外ページを補正する',()=>{
  const entries=sortStorage(storageEntries(data,makeGame(),'gear'),'recent');
  assert.equal(entries[0].id,'10000');
  const p=storagePage(entries,0);assert.equal(p.entries.length,STORAGE_PAGE_SIZE);
  const ids=Array.from({length:p.pages},(_,i)=>storagePage(entries,i).entries).flat().map(e=>e.id);
  assert.deepEqual(ids,entries.map(e=>e.id));assert.equal(new Set(ids).size,10000);
  assert.equal(storagePage(entries,99999).page,p.pages-1);
  assert.equal(storagePage(entries,-1).page,0);
  assert.equal(storagePage([],100).entries.length,0);
});
test('制作評価・保存済みの等級を優先し、旧方式の装備は未評価と表示する',()=>{
  const game=makeGame(3);
  game.storage.gear[0].rarity = 'unique';
  game.storage.gear[1].rarity = 'unique';
  game.storage.gear[1].craftRating = { rarity: 'rare' };
  const before = structuredClone(game);
  const entries = storageEntries(data,game,'gear');
  assert.match(entries[0].description, /^未評価/);
  assert.match(entries[1].description, /^レア/);
  assert.match(entries[2].description, /^コモン/);
  assert.equal(filterStorage(entries, { rarity: 'common' }).length, 1);
  assert.equal(sortStorage(entries, 'rarity_desc').at(-1).id, entries[0].id);
  assert.deepEqual(game, before);
  assert.equal(storageEntries(data,game,'materials')[0].owned,5);
  assert.equal(storageEntries(data,game,'items')[0].name,'道具');
});
class Element {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  set className(v){this.attrs.class=v;}
  append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  addEventListener(k,v){this.events[k]=v;}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  click(){if(!('disabled'in this.attrs))this.events.click?.();}
  change(value){this.events.change?.({target:{value}});}
  input(value){this.events.input?.({target:{value}});}
}
const nodes=n=>[n,...n.children.flatMap(nodes)];
test('実際の所持品ビューは48カードだけを生成し、ページ移動・絞り込み・検索が機能する',()=>{
  const saved={document:globalThis.document,Node:globalThis.Node};
  Object.assign(globalThis,{Node:Element,document:{createElement:t=>new Element(t),createTextNode:s=>new Element('',String(s))}});
  try{
    const previewGame=makeGame(2);
    previewGame.storage.gear[1].craftRating = { rarity: 'rare', score: 8.982 };
    previewGame.storage.gear[1].affixes = { STR: 1.2, CRT: 1.26 };
    const preview=storageView(data,previewGame,{mode:'gear',selected:{gear:'2'}});
    const detail=nodes(preview).find(n=>n.attrs['aria-label']==='所持品の詳細');
    assert.doesNotMatch(detail.textContent,/引きの平均|共通：|固定：/);
    assert.ok(nodes(detail).some(n=>n.tag==='strong' && n.textContent==='DEF +4'));
    assert.match(detail.textContent,/STR \+2/);
    assert.match(detail.textContent,/会心率 \+1\.3%/);

    const game=makeGame(1000); game.storage.gear[0].locked=true;
    const before=structuredClone(game),state={mode:'gear'};
    const root=storageView(data,game,state);
    const cards=()=>nodes(root).filter(n=>n.attrs.class==='shop-slot');
    const find=(key,val)=>nodes(root).find(n=>n.attrs[key]===val);
    assert.equal(cards().length,48);
    assert.ok(cards().every(n=>n.attrs['data-rarity'] && !/コモン|レア|ユニーク/.test(n.textContent)));
    assert.ok(cards().every(n=>n.attrs.title));
    find('aria-label','保護状態').change('locked');assert.equal(cards().length,1);
    assert.match(cards()[0].textContent,/保護中/);
    find('aria-label','保護状態').change('unlocked');assert.equal(cards().length,48);
    assert.ok(cards().every(c=>!c.textContent.includes('保護中')));
    find('aria-label','保護状態').change('');
    find('data-storage-page','next').click();assert.equal(state.pages.gear,1);assert.equal(cards().length,48);
    find('aria-label','装備部位').change('shield');
    assert.equal(state.pages.gear,0);assert.ok(cards().every(n=>n.attrs['aria-label'].includes('鉄の盾')));
    const search=find('aria-label','名前検索');search.input('存在しない名前');assert.equal(cards().length,0);
    assert.match(root.textContent,/条件に合う所持品がありません/);
    search.input('鉄');assert.equal(cards().length,48);
    cards()[2].click();assert.equal(cards().filter(n=>n.attrs['aria-pressed']==='true').length,1);
    assert.deepEqual(game,before);
  }finally{Object.assign(globalThis,saved);}
});
