import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLootIcons } from '../js/ui/victory-view.js';

class NodeStub {
  constructor(tag, text='') { this.tag=tag; this.text=text; this.attrs={}; this.children=[]; }
  setAttribute(k,v) { this.attrs[k]=String(v); }
  set className(v) { this.attrs.class=v; }
  append(...children) { this.children.push(...children); }
  addEventListener() {}
  get textContent() { return this.text+this.children.map(c=>c.textContent).join(''); }
}
const nodes=n=>[n,...n.children.flatMap(nodes)];
test('戦利品の枠色用属性を維持し、装備名にはレアリティを含めない',()=>{
  const old={Node:globalThis.Node,document:globalThis.document};
  Object.assign(globalThis,{Node:NodeStub,document:{createElement:t=>new NodeStub(t),createTextNode:s=>new NodeStub('',String(s))}});
  try {
    const data={equipment:new Map([['x',{id:'x',name:'鉄の剣',star:1,slot:'weapon',kind:'sword'}]]),rarityTable:[{id:'origin',name:'オリジン'}]};
    const root=createLootIcons(data,{gear:[{id:'x',rarity:'origin',enh:2}]},()=> '鉄の剣（オリジン）');
    const tile=nodes(root).find(n=>n.attrs['data-rarity']==='origin');
    assert.ok(tile);
    assert.equal(tile.attrs.title,'オリジン');
    assert.match(tile.attrs['aria-label'],/オリジン/);
    assert.match(tile.textContent,/鉄の剣 \+2/);
    assert.doesNotMatch(tile.textContent,/オリジン/);
  } finally { Object.assign(globalThis,old); }
});
test('現行7等級の枠色を区別し、旧装備はコモンと同じ灰色を使う',()=>{
  const css=readFileSync(new URL('../css/style.css',import.meta.url),'utf8');
  const ids=['common','uncommon','rare','epic','legendary','artifact','origin'];
  const colors=ids.map(id=>css.match(new RegExp('data-rarity="'+id+'"\\][^{]*\\{ --gear-rarity-color: (#[0-9a-f]{6})'))?.[1]);
  assert.ok(colors.every(Boolean));
  assert.equal(new Set(colors).size,7);
  assert.match(css, /\[data-rarity="common"\], \[data-rarity="unique"\] \{/);
  const rgb=colors[6].slice(1).match(/../g).map(x=>parseInt(x,16));
  assert.ok(rgb[0]>rgb[1]+80 && rgb[0]>rgb[2]+80);
});
