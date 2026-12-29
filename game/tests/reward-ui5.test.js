import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {groupIdenticalGear,aggregateRewardMaterials,rewardBreakdown} from '../js/ui/reward-summary.js';
import {createLootIcons,createVictoryView} from '../js/ui/victory-view.js';
import {quoteA4,candidateGearGroups,gradeForStar} from '../../docs/design/equipment-ui-20261229/ui5/reward-model.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const spec=read('../../docs/design/equipment-magic-stones-20261229/drop-quality-a2-a4/a4/candidate.json');
const ui=read('../../docs/design/equipment-ui-20261229/ui5/a4-ui-data.json');
const gearModels=read('../../docs/design/equipment-ui-20261229/ui4/sample-equipment.json').models;

test('現行装備はUIDのみ違う同性能個体をまとめ、強化・付与・レアリティ等の差は維持',()=>{
 const base={id:'sword',rarity:'rare',enh:0,affixes:{STR:5,DEX:2}};
 const items=[{...base,uid:1},{...base,uid:2,affixes:{DEX:2,STR:5}},{...base,uid:3,enh:1},{...base,uid:4,affixes:{STR:6,DEX:2}},{...base,uid:5,rarity:'epic'},{...base,uid:6,dropLineupElement:'fire'}];
 const before=structuredClone(items),groups=groupIdenticalGear(items);
 assert.deepEqual(groups.map(g=>g.count),[2,1,1,1,1]);assert.equal(groups[0].item.uid,1);
 assert.deepEqual(items,before);
});
test('素材の重複行と踏破報酬を重複計上しない。探索分も合計に含む',()=>{
 const loot={gold:70,gear:[{uid:1}],materials:[{id:'a',count:2},{id:'a',count:3},{id:'b',count:1}],
 clearMaterials:[{id:'a',count:1},{id:'a',count:1}],gathered:[{id:'a',count:4},{id:'b',count:1}]};
 const before=structuredClone(loot),s=rewardBreakdown(loot);
 assert.deepEqual(s.materials,[{id:'a',count:3},{id:'b',count:1}]);
 assert.deepEqual(s.clearMaterials,[{id:'a',count:2}]);assert.equal(s.materialCount,11);assert.equal(s.gearCount,1);
 assert.deepEqual(loot,before);
 assert.deepEqual(aggregateRewardMaterials([{id:'a',count:0},{id:'a',count:1},{id:'a',count:2}]),[{id:'a',count:3}]);
 assert.deepEqual(rewardBreakdown({materials:[{id:'a',count:1}],clearMaterials:[{id:'a',count:3},{id:'b',count:1}]}).clearMaterials,[{id:'a',count:1}]);
});
test('A4設計の123地点×4効果を公表費用表と照合。★帯、対象、選択の相互排他',()=>{
 assert.equal(ui.sites.length,123);assert.equal(new Set(ui.sites.map(s=>s.id)).size,123);
 assert.deepEqual([1,4,5,8,9,12].map(gradeForStar),[0,0,1,1,2,2]);
 for(const site of ui.sites){
  const grade=gradeForStar(site.star),stock={[spec.material_ids.search[grade]]:4,[spec.material_ids.quality[grade]]:1};
  const target=ui.targets.find(t=>t.star===site.star);
  assert.ok(target,site.id);
  const opts={cleared:true,stock,gold:1e8};
  for(const [key,targetId,column] of [['search','weapon','category'],['precise',target.id,'precise'],['quantity',undefined,'quantity'],['quality',undefined,'quality']]){
   const quote=quoteA4(spec,ui,site,[{key,target:targetId}],opts);
   assert.equal(quote.gold,site.gold[column],site.id+' '+key);assert.ok(quote.available,site.id+' '+key+':'+quote.reasons);
  }
  const combo=[{key:'precise',target:target.id},{key:'quantity'},{key:'quality'}];
  const q=quoteA4(spec,ui,site,combo,opts);
  assert.equal(q.gold,site.gold.precise+site.gold.quantity+site.gold.quality);
  assert.deepEqual(q.materials.map(m=>[m.id,m.count]),[[spec.material_ids.search[grade],4],[spec.material_ids.quality[grade],1]]);
  assert.ok(q.available);
  assert.equal(quoteA4(spec,ui,site,combo,{...opts,reservedSlots:1}).available,false);
  assert.equal(quoteA4(spec,ui,site,combo,{...opts,cleared:false}).available,false);
  assert.equal(quoteA4(spec,ui,site,combo,{...opts,stock:{}}).available,false);
  assert.equal(quoteA4(spec,ui,site,combo,{...opts,gold:q.gold-1}).available,false);
  assert.equal(quoteA4(spec,ui,site,[{key:'search',target:'weapon'},combo[0]],opts).available,false);
  assert.equal(quoteA4(spec,ui,site,[{key:'quantity'},{key:'quantity'}],opts).available,false);
  assert.equal(quoteA4(spec,ui,site,[{key:'precise',target:'no-such-type'}],opts).available,false);
 }
});
test('次期装備は同一型・同品質だけ集約し、+0〜+3以外は拒否',()=>{
 const id=gearModels[0].id,other=gearModels[1].id;
 const grouped=candidateGearGroups([{modelId:id,quality:0},{modelId:id,quality:2},{modelId:id,quality:2},{modelId:other,quality:2}],gearModels);
 assert.equal(grouped.length,3);assert.equal(grouped.find(g=>g.model.id===id&&g.quality===2).count,2);
 assert.throws(()=>candidateGearGroups([{modelId:id,quality:4}],gearModels));
 assert.throws(()=>candidateGearGroups([{modelId:'missing',quality:0}],gearModels));
});
class NodeStub{
 constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];}
 setAttribute(k,v){this.attrs[k]=String(v);} set className(v){this.attrs.class=v;}
 append(...nodes){this.children.push(...nodes);} addEventListener(){}
 get textContent(){return this.text+this.children.map(c=>c.textContent).join('');}
 all(){return [this,...this.children.flatMap(n=>n.all())];}
}
test('現行報酬DOMは同性能2個と別性能1個を2枠で表示し、素材合計も一致',t=>{
 const saved={Node:globalThis.Node,document:globalThis.document};
 Object.assign(globalThis,{Node:NodeStub,document:{createElement:t=>new NodeStub(t),createTextNode:s=>new NodeStub('',String(s))}});
 t.after(()=>Object.assign(globalThis,saved));
 const data={equipment:new Map([['x',{id:'x',name:'剣',star:1,slot:'weapon',kind:'sword'}]]),materials:new Map([['a',{id:'a',name:'素材A'}]]),rarityTable:[]};
 const loot={gold:10,gear:[{id:'x',uid:1,rarity:'common'},{id:'x',uid:2,rarity:'common'},{id:'x',uid:3,rarity:'common',enh:1}],materials:[{id:'a',count:4}],clearMaterials:[{id:'a',count:2}],gathered:[{id:'a',count:3}]};
 const root=createLootIcons(data,loot,()=> '剣');
 assert.equal(root.all().filter(n=>n.tag==='button'&&n.attrs['data-rarity']==='common').length,2);
 assert.match(root.textContent,/装備 3個・2枠/);assert.match(root.textContent,/踏破報酬/);assert.match(root.textContent,/獲得素材/);
 const view=createVictoryView({data,game:{},dungeon:{id:'map1_grassland',name:'草原'},party:[],result:{loot,growth:[]},actions:[],backpack:'7',totalGold:10});
 assert.match(view.children[0].textContent,/素材 ×7/);
});
