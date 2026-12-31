import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_FILES,FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedGearSaleRaw,fixedCatalystId,FIXED_CATALYST_MATERIALS,catalystSources,rollCatalysts,validateGearEconomyGeneration} from '../js/fixed-equipment-economy.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {guildMaterialA} from '../js/material-economy-a.js';
import {MATERIAL_A_SITES} from '../js/material-economy-a-data.js';
import {STONE_V3} from '../js/adventure-stones-v3.js';
import {magicSiteImprints} from '../js/magic-stone-economy.js';
const c=buildFixedEquipmentCatalog(await Promise.all(FIXED_EQUIPMENT_FILES.map(async p=>JSON.parse(await readFile(new URL('../../data/'+p,import.meta.url),'utf8')))));
const base=[120,220,400,650,1000,1500,2200,3500,5000,7500,11000,16000];
const d={fixedEquipmentCatalog:c,balance:{equipment_economy:{sale:{baseByStar:base}}},materials:new Map(FIXED_CATALYST_MATERIALS.map(x=>[x.id,x]))};
const fresh=()=>({fixedEquipmentSchema:FIXED_EQUIPMENT_SCHEMA,nextUid:1,gold:1234,party:[],storage:{gear:[],materials:{}}});
const put=(g,model,q)=>{const x=makeFixedEquipmentGear(c,g,model.id,q);g.storage.gear.push(x);return x;};
test('all 1457×4 fixed prices, only star and quality; every weapon maps to actual B catalog group',()=>{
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
test('all guild material rewards use site imprints and mean-star cores; old pools remain unchanged',()=>{
  const nodes=Object.entries(MATERIAL_A_SITES).map(([id,s])=>({id,rank:s.star,region:Number(/^map(\d+)_/.exec(id)?.[1]??0)}));
  let count=0;
  for(const [alias,[e,im,luck]] of Object.entries(STONE_V3.guild)){
    const key=alias==='world:first5'?'world:map1-5:complete':alias==='world:all20'?'world:map1-20:complete':alias;
    const [scope,id]=key.split(':');const site=MATERIAL_A_SITES[id];
    const opts={fixedEquipment:true,nodes}, r=guildMaterialA(key,{},undefined,opts);
    assert.deepEqual(r.choices,[]);
    if(site){
      const ids=magicSiteImprints(id);
      assert.ok(Object.keys(r.materials).every(k=>ids.includes(k)));
      assert.equal(Object.values(r.materials).reduce((a,b)=>a+b),im.length||1);
      assert.throws(()=>guildMaterialA(key,{},ids[0],opts));
      const rare=ids.at(-1),stock=Object.fromEntries(ids.slice(0,-1).map(k=>[k,5]));
      assert.equal(guildMaterialA(key,stock,undefined,opts).materials[rare],im.length||1);
      if(e<0)assert.ok(guildMaterialA(key).choices.some(k=>k.startsWith('equipment_stone_')));
    }else if(scope==='map'&&key.endsWith(':complete')){
      const grade=[1,2,3,8].includes(+id)?'low':+id<14?'mid':'high';
      assert.deepEqual(r.materials,{['ms_core_'+grade]:{low:2,mid:6,high:10}[grade]});
    }else if(scope==='map'){
      assert.equal(Object.values(r.materials).reduce((a,b)=>a+b),key.endsWith(':boss')?3:2);
    }
    count++;
  }
  assert.equal(count,370);
});
