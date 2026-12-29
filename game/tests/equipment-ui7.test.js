import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stoneItems,capacityAt,stoneEquipReason,stoneUnlockReasons,incompatibleStones} from '../../docs/design/equipment-ui-20261229/ui7/stone-display-contract.mjs';
import {buildRecipeCatalog,recipeQuote,craftFixture,visibleMaterial} from '../../docs/design/equipment-ui-20261229/ui3/recipe-model.mjs';
import {equipmentModels,magicEffects,projectEquipment,projectMaterials,materialSources} from '../../docs/design/equipment-ui-20261229/ui4/catalog-model.mjs';
import {qualityEquipmentPage} from '../../docs/design/equipment-ui-20261229/ui2/equipment-quality-view.mjs';
import {candidateGearGroups} from '../../docs/design/equipment-ui-20261229/ui5/reward-model.mjs';
const root='../../docs/design/equipment-ui-20261229/';
const src='../../docs/design/equipment-magic-stones-20261229/';
const json=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const spec=json(src+'magic-stone-candidate.json');
const b4=json(src+'stone-integration-b4/integration.json');
const items=stoneItems(spec),byId=new Map(items.map(s=>[s.id,s]));
const sample=json(root+'ui3/sample-recipes.json');
const recipeData=process.env.UI3_FULL_RECIPE_JSON?JSON.parse(readFileSync(process.env.UI3_FULL_RECIPE_JSON)):sample;
const recipe=buildRecipeCatalog(spec,recipeData);
const gearData=process.env.UI7_A2_JSON?JSON.parse(readFileSync(process.env.UI7_A2_JSON)):json(root+'ui4/sample-equipment.json');
const models=equipmentModels(gearData);
const context={spec,progress:12,knownSpecies:new Set(items.map(s=>s.species).filter(Boolean)),mainGroup:'blade',owned:1,active:[]};

test('B4 and V2 are the same master: all 693 armory and encyclopedia variants and imported recipe rows agree',()=>{
  assert.deepEqual(b4.master,spec);
  const catalog=magicEffects(spec).flatMap(e=>e.variants);
  assert.equal(catalog.length,693);
  assert.equal(new Set(items.map(i=>i.id)).size,693);
  for(const row of [...catalog,...recipe]){
    const base=byId.get(row.id);
    for(const key of ['name','rank','group','cost','minStar','value','unit','description','species','exclusive']){
      assert.deepEqual(row[key],base[key],row.id+' '+key);
    }
  }
  assert.equal(items.filter(i=>i.group==='all').length,63);
  assert.equal(items.filter(i=>i.group!=='all').length,630);
  assert.match(byId.get('gem_blade_elem_fire_high').description,/固定物理の変換 27%.*一致する固定魔法強化 16%/);
  const bad=structuredClone(sample);bad.item_recipes[0].capacity_cost=3;
  assert.throws(()=>buildRecipeCatalog(spec,bad),/不正/);
  const old=structuredClone(sample);old.item_recipes[0].unlock_star=12;
  assert.throws(()=>buildRecipeCatalog(spec,old),/不正/);
});

test('693品×12帯: unlock, capacity, main-hand compatibility, species and expedition lock follow B4',()=>{
  assert.deepEqual(Array.from({length:12},(_,i)=>capacityAt(spec,i+1)),[2,2,2,2,3,3,3,3,4,4,4,4]);
  for(const stone of items)for(let progress=1;progress<=12;progress++){
    const mainGroup=stone.group==='all'?null:stone.group;
    const env={...context,progress,mainGroup};
    assert.equal(!stoneEquipReason(stone,env),progress>=stone.minStar,stone.id+' ★'+progress);
    assert.match(stoneEquipReason(stone,{...env,readOnly:true}),/変更できません/);
    if(stone.species)assert.ok(stoneUnlockReasons(stone,{progress,knownSpecies:new Set()}).some(r=>r.includes('種族情報未確認')));
    if(stone.group!=='all')assert.ok(stoneEquipReason(stone,{...env,mainGroup:null}));
  }
  const fire=byId.get('gem_blade_elem_fire_low'),ice=byId.get('gem_blade_elem_ice_low'),mp=byId.get('gem_all_support_mp_low');
  assert.match(stoneEquipReason(ice,{...context,active:[fire]}),/排他/);
  assert.match(stoneEquipReason(fire,{...context,active:[fire]}),/同効果/);
  assert.deepEqual(incompatibleStones([fire,mp],'focus'),[fire]);
  assert.deepEqual(incompatibleStones([fire,mp],null),[fire]);
  assert.deepEqual(incompatibleStones([fire,mp],'blade'),[]);
  const high=byId.get('gem_blade_elem_fire_high'),mpHigh=byId.get('gem_all_support_mp_high');
  assert.equal(stoneEquipReason(mp,{...context,active:[high]}),'');
  assert.match(stoneEquipReason(mpHigh,{...context,active:[high]}),/容量不足/);
  // A5's source-first corrections do not change the rank unlock.
  for(const overlay of b4.A5Overlay){
    const item=byId.get(overlay.itemId);
    assert.ok(item,overlay.itemId);
    assert.equal(item.minStar,5);
    assert.deepEqual(stoneUnlockReasons(item,{progress:5,knownSpecies:context.knownSpecies}),[]);
  }
});

test('制作可能数と複数個決済、材料・G・完成品の整数境界、種族解禁と遠征中拒否',()=>{
  const fire=recipe.find(x=>x.id==='gem_blade_elem_fire_low');
  const state={progress:5,knownSpecies:new Set(),gold:5000,materials:Object.fromEntries(fire.routes[0].map(x=>[x.id,x.qty*3])),owned:{},readOnly:false};
  const q=recipeQuote(fire,0,state,2);
  assert.equal(q.maxAmount,3);assert.equal(q.available,true);assert.equal(q.cost,fire.gold*2);
  assert.equal(craftFixture(fire,0,state,q),true);assert.equal(state.owned[fire.id],2);
  assert.ok(q.materials.every(m=>state.materials[m.id]===m.qty));
  const saved=structuredClone(state);
  assert.equal(craftFixture(fire,0,state,q),false);assert.deepEqual(state,saved);
  const race={...fire,...byId.get('gem_blade_race_beast_low')};
  assert.match(recipeQuote(race,0,state).reasons.join(' '),/種族情報未確認/);
  state.knownSpecies.add('beast');assert.equal(recipeQuote(race,0,state).available,true);
  state.readOnly=true;assert.equal(recipeQuote(race,0,state).maxAmount,0);
  assert.throws(()=>recipeQuote(fire,0,state,0));
  assert.throws(()=>recipeQuote(fire,0,{...state,gold:NaN}));
  state.owned[fire.id]=Number.MAX_SAFE_INTEGER;
  assert.equal(recipeQuote(fire,0,{...state,readOnly:false}).available,false);
});

test('工房と図鑑の固有素材表示は敵と地点の両方を確認した場合に限る',()=>{
  const data=materialSources(json(root+'ui4/sample-materials.json'));
  const source=data.sources[0],material=data.rows.find(r=>r.id===source.material_id);
  const row={id:material.id,name:material.name,type:'unique',owned:0,locations:[source]};
  for(const enemy of [false,true])for(const site of [false,true]){
    const history={materials:new Set(),enemies:new Set(enemy?[source.enemy_id]:[]),sites:new Set(site?[source.dungeon_id]:[])};
    const show=visibleMaterial(row,{materialKnown:()=>false,enemyKnown:id=>history.enemies.has(id),siteKnown:id=>history.sites.has(id)});
    const catalog=projectMaterials(data,history).find(x=>x.id===row.id);
    assert.equal(show.locations.length,enemy&&site?1:0);
    assert.equal(Boolean(catalog),enemy&&site);
    assert.equal(show.name,enemy&&site?material.name:'未確認の固有素材');
  }
});

test('A2 quality identity from picker to catalog to reward, no mixed-quality grouping',()=>{
  if(process.env.UI7_A2_JSON)assert.equal(models.length,844);
  const entries=models.flatMap(model=>[0,1,2,3].map(quality=>({id:model.id+'_'+quality,modelId:model.id,name:model.name,star:model.star,quality,available:true})));
  const seen=new Set();
  for(let page=0;page<Math.ceil(entries.length/24);page++)for(const item of qualityEquipmentPage(entries,{page}).entries)seen.add(item.id);
  assert.equal(seen.size,models.length*4);
  for(const model of models){
    const catalog=projectEquipment([model],{[model.id]:2});
    assert.equal(catalog[0].quality_base.length,3);
    assert.deepEqual(catalog[0].quality_base[2],model.quality_base[2]);
  }
  const groups=candidateGearGroups(entries,models);
  assert.equal(groups.length,entries.length);
  assert.equal(candidateGearGroups([entries[0],entries[0],entries[1]],models).length,2);
});
