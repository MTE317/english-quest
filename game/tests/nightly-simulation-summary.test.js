import test from 'node:test';
import assert from 'node:assert/strict';
import {wilson,quantile,summarizeBattles,summarizeCampaign,compareBattles} from '../verification/nightly-20261231/summary.mjs';
const row={star:1,mode:'balanced',accuracy:.8,site:'test',floor:1,seed:4,enemies:['test'],outcome:'win',rounds:3,questions:10,mpSpent:8,blocked:0};
test('finite and low-probability summaries do not treat zero wins as exact zero',()=>{
 assert.equal(wilson(0,0),null);assert(wilson(0,10)[1]>.2);
 assert(wilson(10,10)[0]<.8);assert.equal(quantile([1,2,3,4],.5),2.5);assert.throws(()=>quantile([1,NaN],.5));
 const result=summarizeBattles([row,{...row,seed:5,outcome:'timeout'}]);
 assert.equal(result.overall.n,2);assert.equal(result.overall.other,1);assert.equal(result.overall.winRate,.5);
 assert.throws(()=>summarizeBattles([row,row]),/duplicate/);
});
test('paired comparison rejects mismatching cases and formations',()=>{
 assert.throws(()=>compareBattles([row],[{...row,seed:6}]),/incompatible/);
 assert.throws(()=>compareBattles([row],[{...row,enemies:['other']}]),/formation/);
 const c=compareBattles([row],[{...row,outcome:'lose',questions:14,mpSpent:9}]);
 assert.equal(c.overall.winToLoss,1);assert.equal(c.overall.questionsDelta.mean,4);
});
test('campaign summary uses only actual completed trips and records declared stop',()=>{
 const data=[{type:'trip',trip:1,star:1,outcome:'clear',battles:2,won:2,q:14,retainedGear:3,spentTown:{magicCrafted:1},effects:['loot_search']},{type:'summary',cutoff:'trip_limit',trip:1}];
 const c=summarizeCampaign(data);assert.equal(c.overall.trips,1);assert.equal(c.overall.magicCrafted,1);assert.equal(c.stop,'trip_limit');
 assert.throws(()=>summarizeCampaign([data[0],data[0]]),/duplicate/);
});
