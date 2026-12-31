import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_EQUIPMENT_SCHEMA } from '../js/fixed-equipment.js';
import { FIXED_DROP_TRIALS, rollFixedEquipmentDrops } from '../js/fixed-equipment-drops.js';

// Minimal legal distribution fixture isolates the actual draw kernel and RNG contract.
const models=star=>['weapon','armor','shield','cloak','accessory'].map((category,i)=>({
  id:category+'_'+star,category,subtype:['sword','light','shield','cloak','ring'][i],slot:'head',star
}));
const catalog={schema:FIXED_EQUIPMENT_SCHEMA,atStar:models};
const expected={normal:[1,.5],strong:[2,.6],midboss:[2,.7],boss:[3,.7],bounty:[4,.75]};
const source=values=>()=>{assert.ok(values.length,'unexpected RNG draw');return values.shift();};

test('independent attempts: every success/failure pattern, exact thresholds, all stars',()=>{
  assert.deepEqual(FIXED_DROP_TRIALS,expected);
  for(const [role,[attempts,chance]] of Object.entries(expected)){
    for(let star=1;star<=12;star++) for(let mask=0;mask<2**attempts;mask++){
      const values=[];let count=0;
      for(let i=0;i<attempts;i++){
        const success=Boolean(mask&(1<<i));
        values.push(success?chance-1e-8:chance);
        if(success){
          count++;
          if(star<12) values.push(.1); // boundary: same star
          values.push(.01,.99999); // model selection and +3
        }
      }
      const result=rollFixedEquipmentDrops(catalog,{star,role},source(values));
      assert.equal(result.length,count);
      assert.ok(result.every(row=>row.id==='weapon_'+star&&row.quality===3));
      assert.equal(values.length,0);
    }
  }
});

test('success only rolls item/quality, upper star at 10% and +0, no guarantee on boss or bounty',()=>{
  for(const [role,[attempts,chance]] of Object.entries(expected)){
    const failed=Array(attempts).fill(chance);
    assert.deepEqual(rollFixedEquipmentDrops(catalog,{star:1,role},source(failed)),[]);
    assert.equal(failed.length,0);
    const values=[0,.099999,.01,...Array(attempts-1).fill(chance)];
    assert.deepEqual(rollFixedEquipmentDrops(catalog,{star:1,role},source(values)),[{id:'weapon_2',quality:0}]);
    assert.equal(values.length,0);
  }
});

test('seeded distributions converge to approved means and all-miss probability',()=>{
  let seed=4721;
  const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(const [role,[attempts,chance]] of Object.entries(expected)){
    let total=0,empty=0;
    for(let i=0;i<20000;i++){
      const count=rollFixedEquipmentDrops(catalog,{star:1,role},rng).length;
      assert.ok(count<=attempts);
      total+=count;empty+=Number(count===0);
    }
    assert.ok(Math.abs(total/20000-attempts*chance)<.035,role+' mean');
    assert.ok(Math.abs(empty/20000-(1-chance)**attempts)<.015,role+' zero');
  }
});

test('saved revisions 5–7 and current revision 8 retain normal thresholds and all other roles use identical draws',()=>{
  for(const [trialRevision,chance] of [[5,.5],[6,.3],[7,.2],[8,.5]]){
    for(const [draw,count] of [[chance-1e-8,1],[chance,0]]){
      assert.equal(rollFixedEquipmentDrops(catalog,{star:1,role:'normal',trialRevision},()=>draw).length,count);
    }
    for(const [role,[attempts,rate]] of Object.entries(expected).filter(([role])=>role!=='normal')){
      assert.equal(rollFixedEquipmentDrops(catalog,{star:1,role,trialRevision},()=>rate-1e-8).length,attempts);
      assert.deepEqual(rollFixedEquipmentDrops(catalog,{star:1,role,trialRevision},()=>rate),[]);
    }
  }
});
