import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectStates,validateSeries} from './select.mjs';
const row=(seed,stage='S0')=>({star:1,stage,profile:'standard',composition:'balanced',diary:false,partySeed:seed,
  game:{party:Array(6).fill({})},members:[{lv:seed}],source:{policy:'main'},metrics:{battles:Number(stage[1])}});
test('whole-state quantiles carry the same seeds into later stages; uncovered stays uncovered',()=>{
  const a=Array.from({length:7},(_,i)=>row(i+1));
  a.push(row(1,'S1'),row(7,'S1'),row(6,'S1'));
  validateSeries(a);
  const b=selectStates(a);
  assert.deepEqual(b.filter(s=>s.stage==='S0').map(s=>s.partySeed),[1,4,7]);
  assert.deepEqual(b.filter(s=>s.stage==='S1').map(s=>[s.partySeed,s.pairedToS0]),[[1,true],[7,true],[6,false]]);
  assert.equal(b.some(s=>s.stage==='S2'),false);
});
test('missing earlier same-series stage is invalid',()=>assert.throws(()=>validateSeries([row(1),row(1,'S2')]),/stage gap/));
