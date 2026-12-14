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

test('guild info uses live discovery, fees and one-time purchase; a goal not discovered is not bought',async ()=>{
 const {loadLiveData}=await import('../difficulty-design/live-data.mjs');
 const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
 const {buyMapInfo}=await import('./budget-policy.mjs');
 const data=await loadLiveData(),g=createNewGame(data,defaultPartySpecs(data));
 const fees=data.balance.guild_habitat.fees;
 const before=g.gold;const spends=[];
 const track=(kind,f)=>{const gold=g.gold;f();spends.push({kind,spent:gold-g.gold});};
 assert(!buyMapInfo(data,g,['map5_sector_zero'],policies.standard,track));
 assert(!buyMapInfo(data,g,['map1_grassland'],policies.saving,track));
 assert(buyMapInfo(data,g,['map5_sector_zero','map1_grassland'],policies.standard,track));
 assert.equal(g.gold,before-fees.map1_grassland);
 assert.deepEqual(spends,[{kind:'guildInfo',spent:fees.map1_grassland}]);
 assert(!buyMapInfo(data,g,['map1_grassland'],policies.standard,track));
});
