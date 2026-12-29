import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_SCHEMA,FIXED_EQUIPMENT_FILES} from '../js/fixed-equipment.js';
import {fixedVictoryRole,fixedControlRequirement,fixedExplorationId,fixedQualityMaterialId,fixedDropSite,fixedVictoryEquipmentDescriptors,rollFixedControlMaterials,rollFixedClearExploration} from '../js/fixed-equipment-acquisition.js';
const catalog=buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(async p=>JSON.parse(await readFile(new URL('../../data/'+p,import.meta.url),'utf8')))));
const seeded=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const ctx=(star,plannedBattles=5,cleared=true)=>({star,plannedBattles,cleared});
test('all 12 stars: costs and exact band; invalid focus and unvisited quality rejected',()=>{
  const income=[1800,3600,6500,12000,20000,27000,47000,68000,100000,130000,235000,305000];
  for(let star=1;star<=12;star++)for(const battles of [2,5,10]){
    const p=ctx(star,battles);
    const requests=[
      [{key:'search',target:{category:'cloak'}},.02,null],
      [{key:'precise',target:{category:'armor',kind:'heavy',part:'body'}},.06,{id:fixedExplorationId(star),count:1}],

      [{key:'quality'},.10,{id:fixedQualityMaterialId(star),count:1}]];
    for(const [entry,fee,material] of requests)assert.deepEqual(fixedControlRequirement(catalog,p,entry),{
      gold:Math.max(10,Math.round(income[star-1]*fee*battles/50)*10),material});
    const baseSale=[144,288,456,660,900,1200,1620,2160,2880,3840,5160,6840][star-1];
    for(const expectedGear of [battles*1.25,(battles-2)*1.25+2+3]){
      assert.deepEqual(fixedControlRequirement(catalog,{...p,baseSale,expectedGear},{key:'quantity'}),{
        gold:Math.ceil(baseSale*expectedGear*3/50)*10,material:{id:fixedExplorationId(star),count:3}});
    }
    assert.throws(()=>fixedControlRequirement(catalog,ctx(star,5,false),{key:'quality'}),/踏破済み/);
    assert.throws(()=>fixedControlRequirement(catalog,p,{key:'precise',target:{category:'cloak',kind:'cloak'}}),/詳細探索/);
  }
  assert.throws(()=>fixedControlRequirement(catalog,ctx(1),{key:'precise',target:{category:'weapon',kind:'gun'}}),/対象がありません/);
});
test('highest defeated enemy role: drops once per victory; next star +0; rare extras independent',()=>{
  assert.equal(fixedVictoryRole(['normal','midboss','strong','boss','bounty']),'bounty');
  assert.equal(fixedVictoryRole([]),null);
  for(let star=1;star<=12;star++){
    const run={fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,fixedEquipmentDropSite:fixedDropSite(star,'x','weapon'),adventureSiteV4:'x',
      adventureEffectsV4:[{key:'quantity'},{key:'quality'},{key:'precise',target:{category:'weapon',kind:'sword'}}]};
    const roll=seeded(star), ordinary=fixedVictoryEquipmentDescriptors(catalog,run,'x',star,'boss',roll);
    assert.ok(ordinary.length>=3&&ordinary.length<=6);
    const legacy={...run,fixedEquipmentDropSite:{star,siteId:'x',category:'weapon'},adventureEffectsV4:[]};
    assert.equal(fixedVictoryEquipmentDescriptors(catalog,legacy,'x',star,'boss',roll).length,5);
    for(const g of ordinary){
      const s=catalog.get(g.id).star;assert.ok(s===star||s===star+1);if(s!==star)assert.equal(g.quality,0);
    }
    const rare=fixedVictoryEquipmentDescriptors(catalog,run,'x',star,'boss',seeded(star),{rareEquipment:true});
    assert.deepEqual(rare.slice(0,ordinary.length),ordinary);assert.equal(rare.length,ordinary.length+3);
    assert.ok(rare.slice(-3).every(g=>catalog.get(g.id).star===star));
    assert.throws(()=>fixedVictoryEquipmentDescriptors(catalog,run,'wrong',star,'boss',roll),/スナップショット/);
  }
});
test('battle/control material independent draws, current band and first-clear rewards',()=>{
  for(let s=1;s<=12;s++){
    assert.deepEqual(rollFixedControlMaterials(s,'bounty',()=>0,{rareCrystal:true}),{[fixedExplorationId(s)]:1,[fixedQualityMaterialId(s)]:4});
    assert.deepEqual(rollFixedControlMaterials(s,'normal',()=>.99),{});
    assert.deepEqual(rollFixedControlMaterials(s,null,()=>.99,{rareCrystal:true}),{[fixedQualityMaterialId(s)]:2});
    assert.deepEqual(rollFixedClearExploration(s,true,()=>0),{[fixedExplorationId(s)]:2});
    assert.deepEqual(rollFixedClearExploration(s,true,()=>.99),{[fixedExplorationId(s)]:1});
    assert.deepEqual(rollFixedClearExploration(s,false,()=>.99),{});
  }
});
