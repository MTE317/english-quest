import test from 'node:test';
import assert from 'node:assert/strict';
import {affordableQuantity,stockDecision,policies} from './budget-policy.mjs';
test('latest quotes respect money, stack cap and policy floor',()=>{
 assert.equal(affordableQuantity(1000,200,1,8,4,500),2);
 assert.equal(affordableQuantity(100,600,0,5,10,0),0);
 assert.equal(affordableQuantity(10000,600,10,5,10,500),0);
});
test('a voluntary reserve is not counted as critical inability to afford basic supplies',()=>{
 assert.deepEqual(stockDecision(policies.saving,599,600,0,5,10,true),{quantity:0,wanted:3,unaffordable:true});
 assert.deepEqual(stockDecision(policies.saving,600,600,0,5,10,true),{quantity:1,wanted:3,unaffordable:false});
 assert.equal(stockDecision(policies.saving,600,600,1,5,10,true).unaffordable,false);
 assert.equal(stockDecision(policies.saving,599,600,0,5,10,false).unaffordable,false);
});
