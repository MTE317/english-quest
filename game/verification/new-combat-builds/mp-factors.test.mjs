import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './engine-replay.mjs';
import { makePairedAdapter } from './partial-pair-adapter.mjs';
import { makeFactorAdapter, measure, all } from './mp-factors.mjs';

const inputs={stars:[1],scopes:['expedition'],samples:1,accuracy:[.8],mpDetail:true};
test('metrology preserves the old runner and splits party MP without hidden remainder',async()=>{
  const inTwo=opts=>run({...inputs,...opts,adapter:makePairedAdapter('control')});
  const [baseline,lab]=await Promise.all([inTwo({mpDetail:false}),inTwo({})]);
  const a=baseline.rows[0],b=lab.rows[0],mp=measure(b);
  assert(!Object.hasOwn(a.battles[0],'mpDetail'));
  assert.deepEqual(b.battles.map(({mpDetail,...rest})=>rest),a.battles);
  assert.equal(mp.endMinusStart,mp.normalNet+mp.skillPartyNet+mp.otherCommandNet+mp.turnNet+mp.postWinNet);
  assert(mp.grossPaid>0 && mp.paidEvents>0);
});
test('same enemies and gear in an opt-in fully factored arm and former partial benchmark',async()=>{
  const a=(await run({...inputs,adapter:makeFactorAdapter(all)})).rows[0];
  const b=(await run({...inputs,adapter:makePairedAdapter('partial')})).rows[0];
  assert.deepEqual(a.enemies,b.enemies);
  assert.deepEqual(a.loadout.gearRows,b.loadout.gearRows);
  assert.deepEqual(measure(a),measure(b));
});
test('MP sensitivity remains opt-in and validates its intervention scale',()=>{
  for(const v of [-1,NaN,1.5])assert.throws(()=>makeFactorAdapter(all,{positiveMpScale:v}));
  assert.throws(()=>makeFactorAdapter(all+1));
});
