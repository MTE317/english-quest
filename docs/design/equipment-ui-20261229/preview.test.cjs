const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

class Element {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};this.disabled=false;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  set className(v){this.attrs.class=v;}
  get dataset(){return {screen:this.attrs['data-screen']};}
  addEventListener(k,v){this.events[k]=v;}
  append(...items){this.children.push(...items.map(n=>n instanceof Element?n:new Element('',String(n))));}
  replaceChildren(...items){this.children=[];this.append(...items);}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  set textContent(v){this.text=String(v);this.children=[];}
  set value(v){this.attrs.value=String(v);}
  get value(){return this.attrs.value;}
  click(){if(!this.disabled)this.events.click?.();}
  change(v){this.value=v;this.events.change?.({target:this});}
}
const nodes=n=>[n,...n.children.flatMap(nodes)];
const script=fs.readFileSync(path.join(__dirname,'preview.js'),'utf8');
function fixture(){
  const ids=Object.fromEntries(['content','screen-title','gold','notice','progress','reset'].map(id=>[id,new Element(id)]));
  const tabs=['equip','craft','gear'].map(s=>{const n=new Element('button');n.setAttribute('data-screen',s);return n;});
  // No save/localStorage/fetch APIs are exposed to the fixture.
  vm.runInNewContext(script,{document:{getElementById:id=>ids[id],querySelector:s=>ids[s.slice(1)],querySelectorAll:()=>tabs,createElement:t=>new Element(t)}});
  const content=()=>nodes(ids.content);
  const find=(pred)=>{const n=content().find(pred);assert.ok(n,'missing DOM node');return n;};
  const button=(s)=>find(n=>n.tag==='button'&&n.textContent===s);
  const row=(s)=>find(n=>n.attrs.class==='stone-row'&&n.textContent.includes(s));
  const action=(r,s)=>{const n=nodes(r).find(n=>n.tag==='button'&&n.textContent===s);assert.ok(n);return n;};
  return {ids,tabs,find,button,row,action,content};
}
test('equip: six members, rank, capacity, duplicate effects and exact inventory',()=>{
  const f=fixture();
  const cap=()=>f.find(n=>n.attrs.class==='capacity').attrs['aria-label'];
  assert.equal(f.find(n=>n.attrs.class==='members').children.length,6);
  assert.equal(cap(),'使用容量 2 / 3');
  assert.equal(f.action(f.row('下級・刀剣系・炎の魔石'),'装着').disabled,true);
  assert.equal(f.action(f.row('上級・刀剣系・炎の魔石'),'装着').disabled,true);
  assert.equal(f.action(f.row('下級・射撃系・炎の魔石'),'装着').disabled,true);
  f.button('外す').click();
  assert.equal(cap(),'使用容量 0 / 3');
  f.action(f.row('下級・刀剣系・炎の魔石'),'装着').click();
  f.action(f.row('下級・共通・節魔の魔石'),'装着').click();
  assert.equal(cap(),'使用容量 2 / 3');
  f.find(n=>n.tag==='button'&&n.textContent.startsWith('騎士')).click();
  assert.equal(cap(),'使用容量 0 / 3');
  assert.equal(f.content().filter(n=>n.attrs.class==='stone-row'&&n.textContent.includes('下級・共通・節魔')).length,0);
  f.ids.progress.change('9');
  f.action(f.row('上級・刀剣系・炎の魔石'),'装着').click();
  assert.equal(cap(),'使用容量 3 / 4');
  f.ids.progress.change('1');
  assert.equal(cap(),'使用容量 0 / 2');
  assert.ok(f.row('上級・刀剣系・炎の魔石').textContent.includes('所持 1'));
});
test('craft: exact payment, unavailable recipe, alternate route does not mix',()=>{
  const f=fixture();f.tabs[1].click();
  const craft=()=>f.button('魔石を1個制作');
  const rank=()=>f.find(n=>n.tag==='select'&&n.attrs['aria-label']==='等級');
  assert.ok(craft().disabled);craft().click();
  assert.equal(f.ids.gold.textContent,'75,000 G');
  rank().change('0');assert.ok(!craft().disabled);craft().click();
  assert.equal(f.ids.gold.textContent,'74,500 G');
  assert.match(f.row('下級・刀剣系・炎の魔石').textContent,/所持 2/);
  const materials=()=>f.find(n=>n.attrs.class==='recipe-list').textContent;
  assert.match(materials(),/下級魔石原石3 \/ 1/);
  f.ids.progress.change('9');rank().change('2');assert.match(materials(),/イグニアの焔章/);
  f.button('レシピ B').click();assert.match(materials(),/ベリガナの焦蝕角/);assert.doesNotMatch(materials(),/イグニアの焔章/);
  assert.ok(craft().disabled);
  f.ids.reset.click();assert.equal(f.ids.gold.textContent,'75,000 G');
});
test('gear: quality changes comparison without changing progression',()=>{
  const f=fixture();f.tabs[2].click();f.button('+3').click();
  assert.match(f.find(n=>n.attrs.class==='comparison').textContent,/武器威力229272\+43/);
  f.button('比較を確認').click();
  assert.equal(f.ids.gold.textContent,'75,000 G');assert.match(f.ids.notice.textContent,/比較確認のみ/);
});
test('no production script, save, or external service is imported',()=>{
  const html=fs.readFileSync(path.join(__dirname,'preview.html'),'utf8');
  assert.match(html,/src="preview\.js"/);assert.doesNotMatch(html,/<script[^>]+src="[^"]*game\/js/);
  assert.doesNotMatch(script,/localStorage|sessionStorage|\bfetch\s*\(/);
});
