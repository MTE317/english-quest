import test from 'node:test';
import assert from 'node:assert/strict';
import { filterFacilityEntries,facilityFilters,FACILITY_STATUSES } from '../js/ui/facility-catalog-filter.js';
import { shopView } from '../js/ui/shop-view.js';
class Element {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  set className(v){this.attrs.class=v;}
  get dataset(){return {item:this.attrs['data-item']};}
  get value(){return this.attrs.value??'';}
  set value(v){this.attrs.value=v;}
  append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  addEventListener(k,v){this.events[k]=v;}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  querySelector(){return null;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  click(){if(!('disabled'in this.attrs))this.events.click?.();}
}
const nodes=n=>[n,...n.children.flatMap(nodes)];
const find=(root,p)=>{const n=nodes(root).find(p);assert.ok(n);return n;};
const fixture=fn=>{const prior={Node:globalThis.Node,document:globalThis.document};Object.assign(globalThis,{Node:Element,document:{createElement:t=>new Element(t),createTextNode:s=>new Element('',String(s)),querySelector:()=>null}});try{fn();}finally{Object.assign(globalThis,prior);}};
const entries=Array.from({length:100},(_,i)=>({id:String(i),name:'剣 '+i,star:i%2+1,status:i%3===0?'locked':'stored',owned:1,price:500,category:'weapon',actions:[]}));
test('工房・道具屋の検索は名前・★・保護状態を複合指定し、元の個体を変更しない',()=>{
  const stock=structuredClone(entries);
  assert.deepEqual(filterFacilityEntries(entries,{query:'剣 ９９',star:2,status:'locked'}).map(x=>x.id),['99']);
  assert.equal(filterFacilityEntries(entries,{query:'不存在'}).length,0);
  assert.deepEqual(filterFacilityEntries(entries,{}),stock);
  assert.deepEqual(entries,stock);
});
test('施設の検索入力はIME確定中を無視、明示検索と解除でだけ条件を渡す',()=>fixture(()=>{
  let latest;const root=facilityFilters(entries,{}, {label:'装備',statuses:FACILITY_STATUSES,onChange:f=>latest=f});
  const input=find(root,x=>x.tag==='input');input.value='剣 99';input.events.keydown({key:'Enter',isComposing:true,preventDefault(){throw Error('IME中')}});
  assert.equal(latest,undefined);find(root,x=>x.tag==='button'&&x.textContent==='検索').click();assert.equal(latest.query,'剣 99');
  find(root,x=>x.tag==='button'&&x.textContent==='絞り込み解除').click();assert.deepEqual(latest,{});
}));
test('道具屋の複合検索はページ/対象選択を戻し、全件一括売却の別条件を変更しない',()=>fixture(()=>{
  const state={mode:'sell',page:1,bulkSellStars:[1],bulkSellRarities:['common']};let executions=0;
  const stock=entries.map(x=>({...x,actions:x.status==='locked'?[]:[{count:1,total:x.price,title:'売却を確認',label:'売却する',run:()=>executions++}]}));
  const root=shopView(state,[{id:'sell',label:'売る',entries:stock,categories:[{id:'weapon',label:'武器'}],priceLabel:'売却単価',empty:'なし'}]);
  assert.equal(nodes(root).filter(n=>n.attrs['data-item']).length,48);
  const input=find(root,n=>n.tag==='input');input.value='剣 99';find(root,n=>n.tag==='button'&&n.textContent==='検索').click();
  assert.equal(state.page,0);assert.equal(state.item,'99');assert.equal(nodes(root).filter(n=>n.attrs['data-item']).length,1);
  assert.match(root.textContent,/全100件 ／ 該当1件/);assert.equal(nodes(root).filter(n=>n.tag==='button'&&n.textContent==='売却する').length,0);
  find(root,n=>n.tag==='button'&&n.textContent==='絞り込み解除').click();
  assert.equal(nodes(root).filter(n=>n.attrs['data-item']).length,48);assert.deepEqual(state.bulkSellStars,[1]);assert.deepEqual(state.bulkSellRarities,['common']);assert.equal(executions,0);
}));
