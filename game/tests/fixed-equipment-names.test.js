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
// Exact JSON serialization after omitting the sole mutable display field,
// measured before the rename, at ebc22e1651359cae207cc56cd7292a8fb79c4072.
// A subsequent *intentional* equipment stat redesign must explicitly replace
// this snapshot, never weaken the name-only migration check silently.
const originalNonNameHash={
  weapon:'a7b3b971f1af3fb25f5aca931970d40581f4ebdfbcb1a0540aededddfe622241',
  armor:'869134a2aa9bc056763a65f79e4467fa6c1b8f325b5af5e231a7bba4e456aa94',
  shield:'b51cb6c021060a3555023637e49bd32cba51547a919c5709e4a5f019a1f78379',
  cloak:'61b15824c41f191d35fc4a8e35982c421bfe30d5e55d39e3c34a90f4837ed728',
  accessory:'4c9d09e2e4262049316faaf176c38df997d650aecdc0038a70107213edbd0288',
};
const stripName=({name:_,...rest})=>rest;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('rename every fixed equipment model without changing any non-name field or saved gear identity',()=>{
  assert.equal(names.schema,'fixed-equipment-names-v1');
  assert.equal(ledger.models.length,844);
  assert.equal(oldNames.size,844);
  assert.deepEqual(Object.keys(names.names).sort(),current.models.map(x=>x.id).sort());
  assert.equal(new Set(Object.values(names.names).map(v=>v.normalize('NFKC').toLocaleLowerCase('ja'))).size,1401);
  for(const pack of packs){
    assert.equal(hash({...pack,models:pack.models.filter(m=>oldNames.has(m.id)).map(stripName)}),originalNonNameHash[pack.category],pack.category);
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
      if(m.category==='cloak')continue;
      unique.set(`precise:${m.category}:${m.subtype}`,{mode:'precise',category:m.category,subtype:m.subtype});
      if(m.category==='armor')unique.set(`precise:armor:${m.subtype}:${m.slot}`,{mode:'precise',category:m.category,subtype:m.subtype,slot:m.slot});
    }
    focuses.push(...unique.values());
    for(const siteCategory of categories){
      for(const focus of focuses){
        for(let rollStar=star;rollStar<=Math.min(star+1,12);rollStar++){
          assert.deepEqual(fixedDropDistribution(previous,star,rollStar,{siteCategory,focus}),fixedDropDistribution(current,star,rollStar,{siteCategory,focus}));
          distributions++;
        }
      }
      for(const role of Object.keys(FIXED_ROLE_QUALITY))for(const quantity of [false,true])for(const quality of [false,true]){
        const options={star,role,siteCategory,focus:null,quantity,quality},seed=123456+rolls++;
        assert.deepEqual(rollFixedEquipmentDrops(previous,options,rng(seed)),rollFixedEquipmentDrops(current,options,rng(seed)));
      }
    }
  }
  assert.ok(distributions>1000);assert.equal(rolls,12*6*5*4);
});
