import test from 'node:test';
import assert from 'node:assert/strict';
import {FIXED_EQUIPMENT_SCHEMA} from '../js/fixed-equipment.js';
import {fixedSiteForNode,fixedVictoryEquipmentDescriptors} from '../js/fixed-equipment-acquisition.js';
import {rollCatalysts,FIXED_CATALYST_MATERIALS} from '../js/fixed-equipment-economy.js';
import {rollMagicUniqueMaterials,magicSiteImprints} from '../js/magic-stone-economy.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {MATERIAL_A_SITES} from '../js/material-economy-a-data.js';
import {rareMaterialImprints,rollRareMagicMaterials,rollBattleMaterialA} from '../js/material-economy-a.js';

const source=values=>()=>{assert.ok(values.length,'unexpected RNG draw');return values.shift();};
const models=star=>['weapon','armor','shield','cloak','accessory'].map((category,i)=>({
  id:category+'_'+star,category,subtype:['sword','light','shield','cloak','ring'][i],slot:'head',star
}));
const catalog={schema:FIXED_EQUIPMENT_SCHEMA,atStar:models};
const site='map1_grassland';
const run={fixedEquipmentSchema:catalog.schema,fixedEquipmentDropSite:fixedSiteForNode(1,site)};
const qty=out=>Object.values(out).reduce((a,b)=>a+b,0);

test('duplicate enemies roll independently; mixed roles retain their own quality and revision 5 stays battle-based',()=>{
  const values=[.499,.1,0,.5,.7,.699,.1,0,.5,.7,.5];
  // normal success (+0), boss miss/success (+1)/miss, normal miss
  const result=fixedVictoryEquipmentDescriptors(catalog,run,site,1,['normal','boss','normal'],source(values));
  assert.deepEqual(result,[{id:'weapon_1',quality:0},{id:'weapon_1',quality:1}]);
  assert.equal(values.length,0);
  assert.equal(fixedVictoryEquipmentDescriptors(catalog,run,site,1,['normal','normal','normal'],()=>0).length,3);
  const old={...run,fixedEquipmentDropSite:{...run.fixedEquipmentDropSite,revision:5}};
  assert.equal(fixedVictoryEquipmentDescriptors(catalog,old,site,1,['normal','normal','normal'],()=>.4).length,1);
  const rev6={...run,fixedEquipmentDropSite:{...run.fixedEquipmentDropSite,revision:6}};
  assert.equal(fixedVictoryEquipmentDescriptors(catalog,rev6,site,1,['normal','normal','normal'],()=>.25).length,3);
  const rev7={...run,fixedEquipmentDropSite:{...run.fixedEquipmentDropSite,revision:7}};
  assert.equal(fixedVictoryEquipmentDescriptors(catalog,rev7,site,1,['normal','normal','normal'],()=>.25).length,0);
  assert.equal(fixedVictoryEquipmentDescriptors(catalog,run,site,1,['normal','normal','normal'],()=>.25).length,3);
  assert.deepEqual(fixedVictoryEquipmentDescriptors(catalog,run,site,1,[],()=>assert.fail('no draw')),[]);
});
test('same ID unique materials accumulate; misses, escape, petrify and legacy duplicate cap',()=>{
  const row=MAGIC_STONE_UNIQUE_MATERIALS.find(r=>r.role==='normal');
  const dead={id:row.enemyId,hp:0};
  const values=[row.chance-1e-6,row.chance,row.chance-1e-6];
  const enemies=[dead,{...dead,fled:true},dead,{...dead,hp:1},{...dead,hp:1,statuses:{petrify:1}}];
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,enemies,source(values),{perEnemy:true}),{[row.id]:2});
  assert.equal(values.length,0);
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[dead,dead],()=>0),{[row.id]:1});
});
test('catalysts each enemy and eligible group, no unrelated role upgrade or excluded species',()=>{
  const enemies=[{role:'normal',types:['beast','giant','machine']},{role:'normal',types:['beast']},
    {role:'boss',types:['dragon']},{role:'bounty',types:['divine_beast','bird']}];
  const values=[.119999,.12,.119999,.449999];
  assert.deepEqual(rollCatalysts(enemies,source(values),{perEnemy:true}),{ms_catalyst_assault:2,ms_catalyst_reach:1});
  assert.equal(values.length,0);
});
test('rare rewards exact boundaries, all 12 stars unique eligible imprints and all 5 catalysts, duplicates allowed',()=>{
  for(let star=1;star<=12;star++){
    const expected=new Set(Object.entries(MATERIAL_A_SITES).filter(([,p])=>p.star===star).flatMap(([id])=>magicSiteImprints(id)));
    const ids=rareMaterialImprints(star);
    assert.equal(ids.length,expected.size);
    assert.deepEqual(new Set(ids),expected);
    for(let i=0;i<ids.length;i++){
      const values=[.399999,(i+.5)/ids.length,.8,.999];
      assert.deepEqual(rollRareMagicMaterials(star,source(values)),{[ids[i]]:1});
      assert.equal(values.length,0);
    }
    for(let i=0;i<5;i++){
      const values=[.4,(i+.5)/5,.8,.999];
      assert.deepEqual(rollRareMagicMaterials(star,source(values)),{[FIXED_CATALYST_MATERIALS[i].id]:1});
      assert.equal(values.length,0);
    }
    assert.deepEqual(rollRareMagicMaterials(star,()=>.8),{});
    assert.deepEqual(rollRareMagicMaterials(star,()=>0),{[ids[0]]:3});
  }
});
test('material settlement keeps normal imprints/jewels battle-based and legacy rare reward site-only',()=>{
  const enemies=Array.from({length:3},()=>({id:'not_unique',role:'normal',types:['beast']}));
  const normal=rollBattleMaterialA(site,1,enemies,()=>0,{fixedEquipment:true,perEnemy:true});
  assert.equal(normal.ms_catalyst_assault,3);
  assert.equal(qty(normal),5); // 3 catalysts + 1 imprint + 1 jewel
  const old=rollBattleMaterialA(site,1,[],()=>0,{fixedEquipment:true,rare:{reward:'crystal'}});
  assert.deepEqual(old,{[magicSiteImprints(site)[0]]:3});
  const newRare=rollBattleMaterialA(site,1,[],()=>.5,{fixedEquipment:true,perEnemy:true,rare:{reward:'crystal'}});
  assert.deepEqual(newRare,{[FIXED_CATALYST_MATERIALS[2].id]:3});
});
