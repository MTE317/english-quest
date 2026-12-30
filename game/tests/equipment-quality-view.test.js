import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { qualityLabel,qualityEquipmentPage,qualityEquipmentView,qualityComparisonView,magicStoneEquipmentView } from '../../docs/design/equipment-ui-20261229/ui2/equipment-quality-view.mjs';

class Element {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
  setAttribute(k,v){this.attrs[k]=String(v);}
  set className(v){this.attrs.class=v;}
  append(...nodes){this.children.push(...nodes.map(n=>n instanceof Element?n:new Element('',String(n))));}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  addEventListener(k,v){this.events[k]=v;}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
  set textContent(v){this.text=String(v);this.children=[];}
  click(){if(!('disabled'in this.attrs))this.events.click?.();}
  change(value){this.events.change?.({target:{value}});}
  input(value){this.events.input?.({target:{value}});}
}
const nodes=n=>[n,...n.children.flatMap(nodes)];
const find=(root,p)=>{const n=nodes(root).find(p);assert.ok(n,'表示対象なし');return n;};
const button=(root,text)=>find(root,n=>n.tag==='button'&&n.textContent===text);
const fixture=fn=>{
  const previous={Node:globalThis.Node,document:globalThis.document};
  Object.assign(globalThis,{Node:Element,document:{createElement:t=>new Element(t),createTextNode:s=>new Element('',String(s))}});
  try{fn();}finally{Object.assign(globalThis,previous);}
};
const makeGear=()=>Array.from({length:1457},(_,i)=>[0,1,2,3].map(q=>({
  id:i+'-'+q,name:'テスト装備 '+i,star:i%12+1,quality:q,slot:i%2?'body':'weapon',slotLabel:i%2?'防具':'武器',
  type:i%2?'heavy':'sword',typeLabel:i%2?'重装':'剣',available:i%3!==0,reason:i%3===0?'必要Lv不足':'',locked:i%5===0,
}))).flat();
test('1457銘柄×4品質の5828候補を個体単位で欠落・重複なく24/48件表示する',()=>{
  const entries=makeGear(),before=structuredClone(entries);
  // 旧enh値や未知品質は+0への暗黙変換をしない。
  entries.push({id:'old',name:'旧品',star:1,enh:3},{id:'bad',name:'無効',star:1,quality:4});
  for(const pageSize of [24,48]){
    const first=qualityEquipmentPage(entries,{},pageSize);
    assert.equal(first.total,5828);
    const all=Array.from({length:first.pages},(_,page)=>qualityEquipmentPage(entries,{page},pageSize).entries).flat();
    assert.equal(all.length,5828);assert.equal(new Set(all.map(e=>e.id)).size,5828);
    assert.equal(qualityEquipmentPage(entries,{page:99999},pageSize).page,first.pages-1);
  }
  assert.deepEqual(entries.slice(0,-2),before);
  const filtered=qualityEquipmentPage(entries,{quality:0,star:'12',slot:'body',protection:'locked',sort:'quality'});
  assert.ok(filtered.total>0);
  assert.ok(filtered.entries.every(e=>e.quality===0&&e.star===12&&e.slot==='body'&&e.locked));
  assert.equal(qualityEquipmentPage(entries,{query:'  テスト装備 ８４３ '}).total,4);
  assert.equal(qualityLabel(0),'+0');assert.equal(qualityLabel(3),'+3');
  assert.throws(()=>qualityLabel('3'));assert.throws(()=>qualityLabel(4));
});
test('品質UIは★・品質を独立表示し、所持品検索・保護フィルターと選択を保存に接続しない',()=>fixture(()=>{
  const entries=makeGear(),before=structuredClone(entries),state={},calls=[];
  const root=qualityEquipmentView({entries,state,mode:'storage',onSelect:id=>calls.push(id)});
  const cards=()=>nodes(root).filter(n=>n.attrs.class==='shop-slot');
  assert.equal(cards().length,48);
  find(root,n=>n.attrs['aria-label']==='品質').change('0');
  assert.ok(cards().every(n=>n.attrs['data-quality']==='0'));
  find(root,n=>n.attrs['aria-label']==='保護状態').change('locked');
  assert.ok(cards().every(n=>n.textContent.includes('保護中')));
  find(root,n=>n.attrs['aria-label']==='品質装備の名前検索').input('存在しない');
  assert.equal(cards().length,0);
  button(root,'絞り込み解除').click();assert.equal(cards().length,48);
  cards()[0].click();assert.equal(calls.length,1);
  assert.ok(cards().some(n=>n.attrs['aria-pressed']==='true'));
  assert.deepEqual(entries,before);
}));
test('装備交換の比較は表示値・返却対象と確認だけ。拒否/読み取り専用では確定不可',()=>fixture(()=>{
  const [a,b]=makeGear().filter(e=>e.available);
  const calls=[],returns=[{name:'中級・刀剣系・炎の魔石'}];
  const rows=[{label:'武器威力',from:42,to:48,delta:'+6',tone:'gain'},{label:'重量',from:3,to:3,delta:'変化なし'}];
  const root=qualityComparisonView({current:a,candidate:b,rows,returns,onConfirm:id=>calls.push(id)});
  assert.match(root.textContent,/所持品へ戻る魔石.*中級・刀剣系/);
  assert.match(root.textContent,/武器威力4248\+6/);
  assert.equal(calls.length,0);button(root,'この装備に替える').click();assert.deepEqual(calls,[b.id]);
  for(const options of [{readOnly:true},{reason:'重量上限'},{candidate:{...b,available:false}},{candidate:{...b,quality:undefined}}]){
    const view=qualityComparisonView({current:a,candidate:b,rows,returns,onConfirm:id=>calls.push(id),...options});
    assert.ok('disabled' in button(view,'この装備に替える').attrs);button(view,'この装備に替える').click();
  }
  assert.equal(calls.length,1);
  const error=qualityComparisonView({current:a,candidate:b,onConfirm(){throw new Error('保存失敗');}});
  button(error,'この装備に替える').click();assert.match(error.textContent,/保存失敗/);
}));
const spec=JSON.parse(readFileSync(new URL('../../docs/design/equipment-magic-stones-20261229/magic-stone-candidate.json',import.meta.url),'utf8'));
const groupNames={...Object.fromEntries(Object.entries(spec.group_map).map(([id,g])=>[id,g.name])),common:'共通'};
const stoneCatalog=spec.effects.flatMap(e=>(e.group_specific?Object.keys(spec.group_map):['common']).flatMap(g=>spec.ranks.map((r,i)=>({
  id:'gem_'+g+'_'+e.id+'_'+r.id,name:r.name+'・'+groupNames[g]+'・'+e.name+'の魔石',
  group:g,groupLabel:groupNames[g],rank:r.id,rankLabel:r.name,category:e.category,cost:r.cost,effect:e.effect+' '+e.values[i]+e.unit,
  owned:1,available:g==='blade'||g==='common',reason:g==='blade'||g==='common'?'':'武器系統が不適合',
}))));
test('実際の63系統693候補で絞り込み・ページ・6人の選択・容量・未所持を確認',()=>fixture(()=>{
  assert.equal(stoneCatalog.length,693);
  assert.equal(new Set(stoneCatalog.map(s=>s.id)).size,693);
  const state={},calls=[],members=Array.from({length:6},(_,i)=>({id:String(i),name:'仲間'+i,weaponGroupLabel:'刀剣系'}));
  const active={...stoneCatalog[0],equipped:true,owned:0};
  const ghost={...stoneCatalog[1],id:'no-stock',name:'所持していない魔石',owned:0};
  const stock=[...stoneCatalog.slice(1),active,ghost];
  const before=structuredClone(stock);
  const config={members,memberId:'0',stones:stock,capacity:3,used:1,state,onMember:id=>calls.push(['member',id]),
    onEquip:(m,id)=>calls.push(['equip',m,id]),onRemove:(m,id)=>calls.push(['remove',m,id])};
  const root=magicStoneEquipmentView(config);
  assert.equal(find(root,n=>n.attrs['aria-label']==='仲間を選択').children.length,6);
  assert.match(root.textContent,/該当692件/);assert.doesNotMatch(root.textContent,/所持していない魔石/);
  assert.equal(nodes(root).filter(n=>n.attrs.class==='panel magic-stone-row').length,25);
  button(root,'次へ').click();assert.equal(state.page,1);
  find(root,n=>n.attrs['aria-label']==='武器系統').change('blade');
  find(root,n=>n.attrs['aria-label']==='等級').change('high');
  assert.ok(nodes(root).filter(n=>n.tag==='button'&&n.textContent==='装着').every(n=>'disabled' in n.attrs));
  find(root,n=>n.attrs['aria-label']==='等級').change('low');
  const usable=nodes(root).find(n=>n.tag==='button'&&n.textContent==='装着'&&!('disabled'in n.attrs));
  assert.ok(usable);usable.click();assert.equal(calls[0][0],'equip');
  button(root,'外す').click();assert.deepEqual(calls[1],['remove','0',active.id]);
  button(root,'仲間5').click();assert.deepEqual(calls[2],['member','5']);
  for(const patch of [{readOnly:true},{capacity:0},{used:4}]){
    const v=magicStoneEquipmentView({...config,...patch});
    assert.ok(nodes(v).filter(n=>n.tag==='button'&&['装着','外す'].includes(n.textContent)).every(n=>'disabled'in n.attrs));
  }
  assert.deepEqual(stock,before);
}));

test('所持魔石には未装着数・装着中数を分け、48件ずつ閲覧する',async()=>{
  const {magicStoneInventoryView}=await import('../../docs/design/equipment-ui-20261229/ui2/equipment-quality-view.mjs');
  fixture(()=>{
    const stock=stoneCatalog.map((s,i)=>({...s,owned:i===0?0:1,equippedCount:i===0?1:0}));
    const unused={...stock[1],id:'unused',name:'未所持',owned:0,equippedCount:0};
    const before=structuredClone(stock),state={};
    const root=magicStoneInventoryView({stones:[...stock,unused],state});
    assert.match(root.textContent,/全693種類/);
    assert.equal(nodes(root).filter(n=>n.tag==='article').length,48);
    find(root,n=>n.attrs['aria-label']==='所持魔石の名前検索').input(stock[0].name);
    assert.match(root.textContent,/所持 0個 ／ 装着中 1個/);
    assert.doesNotMatch(root.textContent,/未所持/);
    assert.deepEqual(stock,before);
  });
});
