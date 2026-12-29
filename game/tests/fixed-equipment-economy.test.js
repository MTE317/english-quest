import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildFixedEquipmentCatalog,FIXED_EQUIPMENT_FILES,FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedGearSaleRaw,fixedCatalystId,FIXED_CATALYST_MATERIALS,fixedDismantleQuote,fixedDismantle,validateGearEconomyGeneration} from '../js/fixed-equipment-economy.js';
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
      assert.deepEqual(fixedDismantleQuote(d,[x]),{count:1,fragments:{},powder:0,catalysts:{[id]:1}});
    }else assert.throws(()=>fixedDismantleQuote(d,[x]),/武器以外/);
  }
});
test('dismantle exactly once, no gold, no partial mutations on lock, duplicate, fake, equipped, overflow or mixed gear',()=>{
  const g=fresh(), model=c.models.find(x=>x.category==='weapon'), id=fixedCatalystId(model.subtype);
  const a=put(g,model,0), b=put(g,model,3);
  const unchanged=fn=>{const before=structuredClone(g);assert.throws(fn);assert.deepEqual(g,before);};
  unchanged(()=>fixedDismantle(d,g,[a,a]));
  unchanged(()=>fixedDismantle(d,g,[{...a}]));
  b.locked=true;unchanged(()=>fixedDismantle(d,g,[a,b]));delete b.locked;
  g.party=[{equip:{weapon:a}}];unchanged(()=>fixedDismantle(d,g,[b,a]));g.party=[];
  g.storage.gear.push(a);unchanged(()=>fixedDismantle(d,g,[a]));g.storage.gear.pop();
  g.storage.materials[id]=Number.MAX_SAFE_INTEGER;unchanged(()=>fixedDismantle(d,g,[a,b]));delete g.storage.materials[id];
  unchanged(()=>validateGearEconomyGeneration(g,{id:a.id}));
  const ret=fixedDismantle(d,g,[a,b]);assert.deepEqual(ret.catalysts,{[id]:2});
  assert.equal(g.storage.materials[id],2);assert.equal(g.gold,1234);assert.equal(g.storage.gear.length,0);
  unchanged(()=>fixedDismantle(d,g,[a]));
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
