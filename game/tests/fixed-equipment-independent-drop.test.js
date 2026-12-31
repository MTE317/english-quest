import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_EQUIPMENT_SCHEMA } from '../js/fixed-equipment.js';
import { FIXED_DROP_TRIALS, fixedDropStarDistribution, rollFixedEquipmentDrops } from '../js/fixed-equipment-drops.js';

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
          values.push(star===1?.1:star===12?.2:.3); // same star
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

test('success only rolls item/quality, ★1 upper drops total 10% and +0, no guarantee on boss or bounty',()=>{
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

test('saved revisions 5–8 and current revision 9 retain normal thresholds and all other roles use identical draws',()=>{
  for(const [trialRevision,chance] of [[5,.5],[6,.3],[7,.2],[8,.5],[9,.5]]){
    for(const [draw,count] of [[chance-1e-8,1],[chance,0]]){
      assert.equal(rollFixedEquipmentDrops(catalog,{star:1,role:'normal',trialRevision},()=>draw).length,count);
    }
    for(const [role,[attempts,rate]] of Object.entries(expected).filter(([role])=>role!=='normal')){
      assert.equal(rollFixedEquipmentDrops(catalog,{star:1,role,trialRevision},()=>rate-1e-8).length,attempts);
      assert.deepEqual(rollFixedEquipmentDrops(catalog,{star:1,role,trialRevision},()=>rate),[]);
    }
  }
});

// Exact integer probability buckets, including the top-tier overflow policy.
test('all 12 tiers and all enemy roles: 100 evenly-spaced successful rolls match the exact star distribution and quality rules',()=>{
  for(let star=1;star<=12;star++){
    const expected=star===1?{1:90,2:9,3:1}:star===12?{11:55,12:45}:star===11?{10:55,11:30,12:15}:{[star-1]:55,[star]:30,[star+1]:10,[star+2]:5};
    assert.deepEqual(Object.fromEntries(fixedDropStarDistribution(star).map(row=>[row.star,Math.round(row.probability*100)])),expected);
    for(const [role,[attempts,chance]] of Object.entries(FIXED_DROP_TRIALS)){
      const counts={};
      for(let i=0;i<100;i++){
        const tierDraw=(i+.5)/100;
        const expectedTier=star===1?tierDraw<.01?3:tierDraw<.1?2:1
          :Math.min(12,star+(tierDraw<.05?2:tierDraw<.15?1:tierDraw<.45?0:-1));
        const values=[0,tierDraw,.01,...(expectedTier<=star?[.9999]:[]),...Array(attempts-1).fill(chance)];
        const result=rollFixedEquipmentDrops(catalog,{star,role},source(values));
        assert.deepEqual(result,[{id:'weapon_'+expectedTier,quality:expectedTier>star?0:3}]);
        assert.equal(values.length,0);
        counts[expectedTier]=(counts[expectedTier]??0)+1;
      }
      assert.deepEqual(counts,expected);
    }
  }
});
test('star cutoffs are exact; saved revision 8 retains the old quality and RNG sequence',()=>{
  for(const [star,draw,tier] of [[1,.009999,3],[1,.01,2],[1,.099999,2],[1,.1,1],
    [5,.049999,7],[5,.05,6],[5,.149999,6],[5,.15,5],[5,.449999,5],[5,.45,4],
    [11,.149999,12],[11,.15,11],[12,.449999,12],[12,.45,11]]){
    const values=[0,draw,.01,...(tier<=star?[.9999]:[])];
    assert.deepEqual(rollFixedEquipmentDrops(catalog,{star,role:'normal'},source(values)),[{id:'weapon_'+tier,quality:tier>star?0:3}]);
    assert.equal(values.length,0);
  }
  for(const [star,draw,tier] of [[1,.099999,2],[1,.1,1],[5,.049999,6],[5,.45,5],[12,null,12]]){
    const values=[0,...(draw===null?[]:[draw]),.01,...(tier<=star?[.9999]:[])];
    assert.deepEqual(rollFixedEquipmentDrops(catalog,{star,role:'normal',trialRevision:8},source(values)),[{id:'weapon_'+tier,quality:tier>star?0:3}]);
    assert.equal(values.length,0);
  }
});

test('loot search raises the success chance to 90% without modifying the star draw, quality, or attempt count',()=>{
  for(const [role,[attempts]] of Object.entries(FIXED_DROP_TRIALS)){
    for(const [draw,tier] of [[.049999,7],[.05,6],[.15,5],[.45,4]]){
      const values=[.899999,draw,.01,...(tier<=5?[.9999]:[]),...Array(attempts-1).fill(.9)];
      assert.deepEqual(rollFixedEquipmentDrops(catalog,{star:5,role,lootSearch:true},source(values)),[{id:'weapon_'+tier,quality:tier>5?0:3}]);
      assert.equal(values.length,0);
      assert.equal(rollFixedEquipmentDrops(catalog,{star:5,role,lootSearch:true},()=>.9).length,0);
    }
  }
});
