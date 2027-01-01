import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedStockRows, fixedStorageView } from '../js/ui/new-equipment-view.js';

const unique='ms_unique_low_map1_bounty_almiraj';
const stone='gem_all_phys_slash_high';
function fixture() {
  const materials=new Map([
    ['ms_core_low',{id:'ms_core_low',name:'下級原石'}],
    ['imprint_stone_element_fire_low',{id:'imprint_stone_element_fire_low',name:'炎の刻印石'}],
    [unique,{id:unique,name:'アルミラージの討伐証'}],
    ['adventure_jewel_bounty',{id:'adventure_jewel_bounty',name:'賞金首の宝珠',description:'冒険追加効果に使用'}],
    ['unowned',{id:'unowned',name:'未所持'}],
  ]);
  const items=new Map([['potion',{id:'potion',name:'回復薬',effect:'heal_hp',description:'HP回復'}]]);
  const data={materials,items};
  const game={party:[{id:'member-1',name:'仲間A'}],storage:{gear:[],materials:{[unique]:3,ms_core_low:2,imprint_stone_element_fire_low:4,adventure_jewel_bounty:5,unowned:0}},
    items:{potion:7},magicStoneV1:{instances:[
      {itemId:stone,ownerMemberId:null},{itemId:stone,ownerMemberId:null},{itemId:stone,ownerMemberId:'member-1'},
    ]}};
  return {data,game};
}
test('素材・道具・宝珠・全所有魔石を重複も欠落もなく分類し、所持品を変更しない',()=>{
  const {data,game}=fixture(),before=structuredClone(game);
  const rows=fixedStockRows(data,game);
  assert.deepEqual(rows.materials.map(r=>[r.name,r.category,r.count]),[
    ['下級原石','core',2],['炎の刻印石','imprint',4],['アルミラージの討伐証','unique',3]]);
  assert.deepEqual(rows.items.map(r=>[r.name,r.category,r.count]),[['回復薬','consumable',7],['賞金首の宝珠','jewel',5]]);
  assert.equal(rows.stones.length,1);
  assert.equal(rows.stones[0].count,3);
  assert.ok(rows.stones[0].extra.some(s=>/総所持 3個.*未装着 2個.*装着中 1個/.test(s)));
  assert.ok(rows.stones[0].extra.includes('装着中：仲間A'));
  assert.match(rows.stones[0].name,/斬/);
  assert.ok(rows.stones[0].description.length>0);
  assert.deepEqual(game,before);
});
class Mock {
  constructor(tag,text=''){this.tag=tag;this.text=text;this.attrs={};this.children=[];this.events={};}
  append(...xs){this.children.push(...xs);}
  replaceChildren(...xs){this.children=xs;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,v){this.events[k]=v;}
  all(){return [this,...this.children.flatMap(x=>x.all())];}
  get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}
  click(){this.events.click();}
}
test('3タブ、分類、アイコン選択、所持数、ページ送りと選択状態を実際の描画で確認する',t=>{
  const {document,Node}=globalThis;
  globalThis.document={createElement:tag=>new Mock(tag),createTextNode:text=>new Mock('text',text)};
  globalThis.Node=Mock;
  t.after(()=>Object.assign(globalThis,{document,Node}));
  const {data,game}=fixture();
  for(let i=0;i<50;i++){
    const id='extra_'+i;
    data.materials.set(id,{id,name:'素材 '+i});
    game.storage.materials[id]=i+1;
  }
  const before=structuredClone(game),state={},root=fixedStorageView(data,game,state);
  const find=(key,value)=>root.all().find(n=>n.attrs[key]===value);
  const selected=()=>root.all().filter(n=>n.attrs['data-stock-id']&&n.attrs['aria-pressed']==='true');
  const detail=()=>root.all().find(n=>n.attrs['aria-label']==='所持品の詳細');
  assert.deepEqual(root.all().filter(n=>n.attrs['data-storage-tab']).map(n=>n.textContent),['武具','素材','道具']);
  assert.equal(find('data-storage-tab','gear').attrs['aria-pressed'],'true');
  assert.ok(find('data-stock-id','stone:'+stone),'全装備にも魔石を表示');
  find('data-storage-category','stone').click();
  assert.equal(selected()[0].attrs['data-stock-id'],'stone:'+stone);
  assert.match(detail().textContent,/総所持 3個.*未装着 2個.*装着中 1個.*仲間A.*所持数：3個/);
  find('data-storage-tab','materials').click();
  assert.equal(root.all().filter(n=>n.attrs['data-stock-id']).length,48);
  assert.ok(root.all().some(n=>n.textContent==='次へ'));
  root.all().find(n=>n.tag==='button'&&n.textContent==='次へ').click();
  assert.equal(state.inventoryViews.materials.page,1);
  assert.equal(root.all().filter(n=>n.attrs['data-stock-id']).length,5);
  find('data-storage-category','unique').click();
  const tile=find('data-stock-id','material:'+unique);
  assert.equal(tile.textContent,'×3');
  assert.ok(tile.all().some(n=>n.attrs['data-item-icon']===unique));
  assert.match(detail().textContent,/アルミラージの討伐証.*所持数：3個/);
  find('data-storage-tab','items').click();
  find('data-stock-id','material:adventure_jewel_bounty').click();
  assert.match(detail().textContent,/賞金首の宝珠.*所持数：5個/);
  assert.equal(selected().length,1);
  assert.ok(find('data-stock-id','material:adventure_jewel_bounty').all().some(n=>n.attrs['data-item-icon']==='adventure_jewel_bounty'));
  find('data-storage-tab','materials').click();
  assert.equal(find('data-storage-category','unique').attrs['aria-pressed'],'true');
  assert.equal(selected()[0].attrs['data-stock-id'],'material:'+unique);
  assert.equal(find('data-storage-category','retired'),undefined);
  find('data-storage-category','core').click();
  assert.match(detail().textContent,/下級原石/);
  find('data-storage-tab','items').click();
  find('data-storage-category','consumable').click();
  assert.match(detail().textContent,/回復薬.*HP回復.*所持数：7個/);
  assert.deepEqual(game,before);
});
test('空の所持品でも3タブと魔石・素材・宝珠の分類を開ける',t=>{
  const {document,Node}=globalThis;
  globalThis.document={createElement:tag=>new Mock(tag),createTextNode:text=>new Mock('text',text)};
  globalThis.Node=Mock;
  t.after(()=>Object.assign(globalThis,{document,Node}));
  const data={materials:new Map(),items:new Map()},game={storage:{gear:[],materials:{}},items:{}};
  const root=fixedStorageView(data,game,{});
  for(const tab of ['gear','materials','items']){
    root.all().find(n=>n.attrs['data-storage-tab']===tab).click();
    assert.match(root.textContent,/この種類の所持品はありません/);
    assert.equal(root.all().filter(n=>n.attrs['data-stock-id']).length,0);
  }
});

test('未登録の旧素材は描画で復活・集約せず、原本を変えず初期化を案内する',()=>{
  const {data,game}=fixture();game.storage.materials.ms_unique_removed=6;
  const before=structuredClone(game);
  assert.throws(()=>fixedStockRows(data,game),/初期化/);
  assert.deepEqual(game,before);
});
