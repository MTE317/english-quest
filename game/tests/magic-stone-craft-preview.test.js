import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildRecipeCatalog,recipeQuote,recipePage,visibleMaterial,craftFixture } from '../../docs/design/equipment-ui-20261229/ui3/recipe-model.mjs';
const json=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const spec=json('../../docs/design/equipment-magic-stones-20261229/magic-stone-candidate.json');
const sample=json('../../docs/design/equipment-ui-20261229/ui3/sample-recipes.json');
const catalog=buildRecipeCatalog(spec,sample);
const high=catalog.find(x=>x.id==='gem_blade_elem_fire_high');
const fixture=()=>({progress:9,gold:110000,materials:Object.fromEntries(high.routes[1].map(x=>[x.id,x.qty])),owned:{},readOnly:false});
test('V3の抜粋は正しい9品、共通IDはgem_all、共通の触媒なし',()=>{
  assert.equal(catalog.length,9);assert.ok(catalog.some(x=>x.id==='gem_all_support_mp_low'));
  assert.ok(catalog.filter(x=>x.group==='all').every(x=>x.routes.every(r=>!r.some(m=>m.type==='catalyst'))));
  assert.equal(high.routes.length,2);
  const bad=structuredClone(sample);bad.item_recipes.push(bad.item_recipes[0]);assert.throws(()=>buildRecipeCatalog(spec,bad));
});
test('代替レシピの混用なし、不足・進行・所持金・読み取り専用を理由表示',()=>{
  const state=fixture();
  assert.equal(recipeQuote(high,0,state).available,false);assert.equal(recipeQuote(high,1,state).available,true);
  state.progress=5;state.gold=0;state.readOnly=true;
  const q=recipeQuote(high,1,state);assert.deepEqual(q.reasons,['攻略到達★9で解禁','所持金不足','操作できない状態です']);
});
test('決済直前に再見積りし、不足なら無変更、成功時には選択した一経路のみ消費',()=>{
  const state=fixture();const quote=recipeQuote(high,1,state);state.gold=1;const before=structuredClone(state);
  assert.equal(craftFixture(high,1,state,quote),false);assert.deepEqual(state,before);
  state.gold=110000;assert.equal(craftFixture(high,1,state,quote),true);assert.equal(state.gold,10000);assert.equal(state.owned[high.id],1);
  assert.ok(quote.materials.every(m=>state.materials[m.id]===0));
  assert.equal(craftFixture(high,1,state,quote),false);
});
test('未開示の固有素材名と敵・地点を隠し、所持だけで敵・地点は開放しない',()=>{
  const row=recipeQuote(high,0,fixture()).materials.find(m=>m.type==='unique');
  const hidden={materialKnown:()=>false,siteKnown:()=>false,enemyKnown:()=>false};
  assert.deepEqual(visibleMaterial(row,hidden),{name:'未確認の固有素材',locations:[]});
  assert.deepEqual(visibleMaterial({...row,owned:1},hidden),{name:row.name,locations:[]});
  const revealed=visibleMaterial(row,{...hidden,siteKnown:()=>true});assert.deepEqual(revealed.locations,[]);
  const both=visibleMaterial(row,{...hidden,siteKnown:()=>true,enemyKnown:()=>true});assert.ok(both.locations.length);
});
test('制作可能のみは複数経路のいずれかの成立で表示、ページング・無該当を扱う',()=>{
  const state=fixture();const page=recipePage(catalog,{query:'刀剣系・炎',rank:'high',craftable:true},state);
  assert.deepEqual(page.entries.map(x=>x.id),[high.id]);
  const expanded=Array.from({length:800},(_,i)=>({...catalog[i%catalog.length],id:'fixture-'+i}));
  const pages=recipePage(expanded,{page:999},state);assert.equal(pages.pages,34);assert.equal(pages.entries.length,8);
  assert.equal(recipePage(catalog,{query:'存在しない'},state).matching,0);
});
if(process.env.UI3_FULL_RECIPE_JSON)test('PR #959全693品・893選択肢と全素材ID・候補IDの整合',()=>{
  const full=buildRecipeCatalog(spec,JSON.parse(readFileSync(process.env.UI3_FULL_RECIPE_JSON)));
  assert.equal(full.length,693);assert.equal(full.reduce((n,x)=>n+x.routes.length,0),893);
  assert.equal(new Set(full.map(x=>x.id)).size,693);
  const expected=spec.effects.flatMap(e=>(e.group_specific?Object.keys(spec.group_map):['all']).flatMap(g=>spec.ranks.map(r=>'gem_'+g+'_'+e.id+'_'+r.id)));
  assert.deepEqual([...full.map(x=>x.id)].sort(),expected.sort());
});
