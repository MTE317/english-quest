import {focusSubtype} from '../js/fixed-equipment-focus.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {FIXED_EQUIPMENT_FILES,buildFixedEquipmentCatalog,fixedEquipmentPerformance,
  fixedEquipmentName,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedDropDistribution,rollFixedEquipmentDrops,FIXED_ROLE_QUALITY} from '../js/fixed-equipment-drops.js';
import {fixedGearSaleRaw} from '../js/fixed-equipment-economy.js';

const json=file=>JSON.parse(fs.readFileSync(new URL(file,import.meta.url),'utf8').replace(/^\uFEFF/,''));
const packs=FIXED_EQUIPMENT_FILES.map(file=>json('../../data/'+file));
const names=json('../../data/fixed_equipment_v1/names.json');
const ledger=json('../../docs/design/equipment-naming-20261229/catalog.json');
const oldNames=new Map(ledger.models.map(x=>[x.id,x.oldName]));
const oldPacks=packs.map(p=>({...p,models:p.models.map(m=>({...m,name:oldNames.get(m.id)??m.name}))}));
const current=buildFixedEquipmentCatalog(packs), previous=buildFixedEquipmentCatalog(oldPacks);
// STEP7 intentionally changes defensive stats. Pin every model except its display name.
const originalNonNameHash={
  weapon:'08880f8c6ba28442b97606a8f7e2c596b11cf77388213c0ed4fc3e3d270615be',
  armor:'e6ca4e58d3598d84e678b38054b5e3014be6aabab1e8e253738a5064dd1c0b81',
  shield:'e3e0d0767d6572fd3e7883587104b02a090403d928a01640cd32f0302fd78442',
  cloak:'10d019d178916c580c87a01fbc485c260c627209e9d59b71e102fcd6e36baf9b',
  accessory:'6fbccafd1f43ef5173fc1e14eb2db34400545b9a1a57441bea45a881467b0f44',
};
const stripName=({name:_,...rest})=>rest;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('rename every fixed equipment model without changing any non-name field or saved gear identity',()=>{
  assert.equal(names.schema,'fixed-equipment-names-v1');
  assert.equal(ledger.models.length,844);
  assert.equal(oldNames.size,844);
  assert.deepEqual(Object.keys(names.names).sort(),current.models.map(x=>x.id).sort());
  assert.equal(new Set(Object.values(names.names).map(v=>v.normalize('NFKC').toLocaleLowerCase('ja'))).size,1457);
  for(const pack of packs){
    assert.equal(hash({...pack,models:pack.models.map(stripName)}),originalNonNameHash[pack.category],pack.category);
  }
  const game={nextUid:1},data={balance:json('../../data/balance.json')};
  for(const model of current.models){
    assert.equal(model.name,names.names[model.id]);
    assert.ok([...model.name].length>=2&&[...model.name].length<=12,model.id);
    assert.ok(!/[（(][12１２]手[）)]/.test(model.name),model.id);
    for(let q=0;q<4;q++){
      // Saved instances contain ID and quality; old serialized identity still
      // loads and simply resolves the new label on the same exact stat row.
      const gear=JSON.parse(JSON.stringify(makeFixedEquipmentGear(previous,game,model.id,q)));
      const a=fixedEquipmentPerformance(previous,gear),b=fixedEquipmentPerformance(current,gear);
      assert.deepEqual(stripName(a),stripName(b),model.id);
      assert.equal(b.name,model.name);
      assert.equal(fixedEquipmentName(current,gear),model.name+(q?` +${q}`:''));
      assert.equal(fixedGearSaleRaw({...data,fixedEquipmentCatalog:previous},gear),fixedGearSaleRaw({...data,fixedEquipmentCatalog:current},gear),model.id);
    }
  }
});
test('name-only revision preserves drop distributions, legal focus, and same-seed acquisition for every star and role',()=>{
  const categories=[null,'weapon','armor','shield','cloak','accessory'];
  let distributions=0,rolls=0;
  function rng(seed){let x=seed;return()=>((x=Math.imul(1664525,x)+1013904223|0)>>>0)/4294967296;}
  for(let star=1;star<=12;star++){
    const focuses=[null];
    const unique=new Map();
    for(const m of current.atStar(star)){
      unique.set('category:'+m.category,{mode:'category',category:m.category});
      const subtype=focusSubtype(m);
      unique.set(`precise:${m.category}:${subtype}`,{mode:'precise',category:m.category,subtype});
      if(m.category==='armor')unique.set(`precise:armor:${m.subtype}:${m.slot}`,{mode:'precise',category:m.category,subtype,slot:m.slot});
    }
    focuses.push(...unique.values());
    for(const siteCategory of categories){
      for(const focus of focuses){
        for(let rollStar=star;rollStar<=Math.min(star+1,12);rollStar++){
          assert.deepEqual(fixedDropDistribution(previous,star,rollStar,{legacy:true,siteCategory,focus}),fixedDropDistribution(current,star,rollStar,{legacy:true,siteCategory,focus}));
          distributions++;
        }
      }
      for(const role of Object.keys(FIXED_ROLE_QUALITY))for(const quantity of [false,true])for(const quality of [false,true]){
        const options={legacy:true,star,role,siteCategory,focus:null,quantity,quality},seed=123456+rolls++;
        assert.deepEqual(rollFixedEquipmentDrops(previous,options,rng(seed)),rollFixedEquipmentDrops(current,options,rng(seed)));
      }
    }
  }
  assert.ok(distributions>1000);assert.equal(rolls,12*6*5*4);
});
