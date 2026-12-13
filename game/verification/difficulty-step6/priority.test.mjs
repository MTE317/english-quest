import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPriorityStat,matchedLineages,paidRestock } from './priority.mjs';
import { chronology,summarize } from './priority-report.mjs';

test('one target in one field changes; escorts, skill profile and original base stats retained',()=>{
  const g={monsterId:'boss',boss:true,hp:800,str:200,mag:130,spd:150,baseStats:{str:200},skillProfile:{version:2,skills:[{name:'bite'}]}};
  const escort={...structuredClone(g),monsterId:'escort',boss:false};
  const old=structuredClone(g);
  const r=applyPriorityStat([g,escort],'boss','str',.85);
  assert.deepEqual(r,{id:'boss',field:'str',before:200,after:170});
  assert.deepEqual(g,{...old,str:170,baseStats:{str:170}});
  assert.deepEqual(escort,{...old,monsterId:'escort',boss:false});
  assert.equal(applyPriorityStat([escort],'escort','str',.85),null);
});
test('lineage matches exact same seed, chronology and original natural states',()=>{
  const s={star:7,profile:'standard',composition:'balanced',diary:false,source:{policy:'main',kind:'natural-town',seedIndex:8}};
  const r=(stage,partySeed,battles)=>({...s,stage,partySeed,metrics:{battles}});
  assert.deepEqual(matchedLineages([r('S1',1,1),r('S2',2,1),r('S1',3,2),r('S2',3,1),r('S1',4,1),r('S2',4,2)],7).map(x=>x.seed),[4]);
});
test('supplement uses native stock and fees, not a synthetic consumable handout',()=>{
  const items=new Map([['potion',{id:'potion',source:'店',price:50}]]);
  const g={items:{},gold:180};
  assert.deepEqual(paidRestock({items,balance:{}},g,75),[{item:'potion',count:2,gold:100}]);
  assert.equal(g.items.potion,2);assert.equal(g.gold,80);
});
test('pair report separates exact matched cohorts and excludes timeouts',()=>{
  const r={star:7,stage:'S1',role:'boss',check:'full',arm:'current',partySeed:1,seed:2,accuracy:80,outcome:'loss',battleCount:136};
  const p=[r,{...r,arm:'str-15',outcome:'win'},{...r,stage:'S2',outcome:'win',battleCount:141}];
  assert.equal(summarize(p).find(x=>x.arm==='str-15').improved,1);
  assert.deepEqual(chronology(p).map(x=>[x.pairs,x.S1wins,x.S2wins]),[[1,0,1]]);
});
test('unmodified STEP6 route reproduces STEP5 outcome and consumption on the actual live engine',async()=>{
  const {loadLiveData}=await import('../difficulty-design/live-data.mjs');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {expedition}=await import('../difficulty-step5/replay.mjs');
  const data=await loadLiveData(),node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
  const s={star:1,stage:'S0',profile:'standard',partySeed:1,game:createNewGame(data,defaultPartySpecs(data))};
  {
    const current=expedition(data,s,node,123,80),tracked=[];
    const again=expedition(data,s,node,123,80,{diagnostic:{before(){return {priorityDiagnostic:{}};},after(c,obs){tracked.push(obs);}}});
    assert.deepEqual(again,current);
    assert(tracked.length>0&&tracked[0].openingOrder.some(x=>x.side==='ally'));
    const enemies=tracked.flatMap(x=>x.openingOrder.filter(y=>y.side==='enemy'));
    assert(enemies.length>0&&enemies.every(x=>data.monsters.has(x.id)));
  }
});
