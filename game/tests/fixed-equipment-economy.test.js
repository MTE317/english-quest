import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_FILES,FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedGearSaleRaw,fixedCatalystId,FIXED_CATALYST_MATERIALS,catalystSources,rollCatalysts,validateGearEconomyGeneration} from '../js/fixed-equipment-economy.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {guildMaterialA} from '../js/material-economy-a.js';
import {MATERIAL_A_SITES} from '../js/material-economy-a-data.js';
import {STONE_V3} from '../js/adventure-stones-v3.js';
import {fixedExplorationId,fixedQualityMaterialId} from '../js/fixed-equipment-acquisition.js';
const c=buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(async p=>JSON.parse(await readFile(new URL('../../data/'+p,import.meta.url),'utf8')))));
const base=[144,288,456,660,900,1200,1620,2160,2880,3840,5160,6840];
const d={fixedEquipmentCatalog:c,balance:{equipment_economy:{sale:{baseByStar:base}}},materials:new Map(FIXED_CATALYST_MATERIALS.map(x=>[x.id,x]))};
const fresh=()=>({fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,nextUid:1,gold:1234,party:[],storage:{gear:[],materials:{}}});
const put=(g,model,q)=>{const x=makeFixedEquipmentGear(c,g,model.id,q);g.storage.gear.push(x);return x;};
test('all 844×4 fixed prices, only star and quality; every weapon maps to actual B catalog group',()=>{
  const g=fresh();
  for(const model of c.models)for(let q=0;q<4;q++){
    const x=makeFixedEquipmentGear(c,g,model.id,q);
    assert.equal(fixedGearSaleRaw(d,{...x,rarity:'origin',enh:99}),base[model.star-1]*[1,1.1,1.25,1.45][q]);
    if(model.category==='weapon'){
      const id=fixedCatalystId(model.subtype);
      assert.equal(id,'ms_catalyst_'+magicStoneCatalog.weaponGroup(model.subtype));
      assert.ok(d.materials.has(id));
    }
  }
  assert.throws(()=>validateGearEconomyGeneration(g,{id:'old'}));
});

test('16 species, two excluded species and mixed types use one draw per eligible catalyst',()=>{
  const expected={blade:['humanoid','undead','amorphous','demon'],assault:['beast','giant','golem'],
    reach:['plant','aquatic','dragon'],ranged:['bird','insect','machine'],focus:['spirit','ghost','fairy']};
  for(const [group,types] of Object.entries(expected)){
    for(const t of types)assert.deepEqual(catalystSources([t]),['ms_catalyst_'+group]);
    for(const special of ['divine_beast','aberration'])assert.deepEqual(catalystSources([...types,special]),[]);
  }
  const rows=[{role:'normal',types:['beast','machine']},{role:'strong',types:['giant']},
    {role:'boss',types:['dragon']},{role:'bounty',types:['aberration','bird']}];
  let draws=0;
  assert.deepEqual(rollCatalysts(rows,()=>{draws++;return .15}),{ms_catalyst_assault:1,ms_catalyst_reach:1});
  assert.equal(draws,3);
  assert.deepEqual(rollCatalysts([],()=>assert.fail()),{});
  for(const [role,rate] of Object.entries({normal:.12,strong:.2,midboss:.30,boss:.45,bounty:.60})){
    const enemy={role,types:['ghost','fairy']};
    assert.deepEqual(rollCatalysts([enemy,enemy],()=>rate-1e-6),{ms_catalyst_focus:1});
    assert.deepEqual(rollCatalysts([enemy],()=>rate),{});
  }
});
test('all guild material reward keys use fixed same-band controls; old pools remain unchanged',()=>{
  const nodes=Object.entries(MATERIAL_A_SITES).map(([id,s])=>({id,rank:s.star,region:Number(/^map(\d+)_/.exec(id)?.[1]??0)}));
  let count=0;
  for(const [alias,[e,im,luck]] of Object.entries(STONE_V3.guild)){
    const key=alias==='world:first5'?'world:map1-5:complete':alias==='world:all20'?'world:map1-20:complete':alias;
    const [scope,id]=key.split(':');const site=MATERIAL_A_SITES[id];
    const star=site?.star??Math.max(...nodes.filter(n=>scope==='map'?n.region===Number(id):n.region<=(id==='map1-5'?5:20)).map(n=>n.rank));
    const opts={fixedEquipment:true,nodes}, r=guildMaterialA(key,{},undefined,opts);
    assert.equal(r.materials[fixedQualityMaterialId(star)]??0,luck.length,key);
    assert.ok(Object.keys(r.materials).every(k=>!k.startsWith('equipment_stone_')),key);
    assert.ok(r.choices.every(k=>!k.startsWith('equipment_stone_')),key);
    if(site){
      if(e<0){
        assert.ok(r.choices.includes(fixedExplorationId(star)),key);
        assert.equal(guildMaterialA(key,{},fixedExplorationId(star),opts).materials[fixedExplorationId(star)],1,key);
        assert.throws(()=>guildMaterialA(key,{},'equipment_stone_sword',opts));
        assert.ok(guildMaterialA(key).choices.some(k=>k.startsWith('equipment_stone_')),key);
      }else assert.equal(r.materials[fixedExplorationId(star)]??0,e,key);
    }else assert.ok(!Object.keys(r.materials).some(k=>k.startsWith('exploration_crystal_')),key);
    count++;
  }
  assert.equal(count,370);
});
