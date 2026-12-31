import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,wilson95} from '../verification/nightly-20261231/summarize-expeditions.mjs';
const provenance={baselineSHA:'a',runnerHash:'b',config:{accuracy:.8}};
const row=(trial,outcome)=>({kind:'expedition',provenance,site:'X',star:1,trial,outcome,correct:1,questions:2,rounds:1,battles:[{role:'normal',questions:2,rounds:1,outcome:'win'}],
  gearReturned:outcome==='clear'?1:null,fieldUse:{ether:1},battleUse:{potion:1},fieldSkills:{}});
test('summaries separate commits and conditions, correlated role counts, unmeasured classes',()=>{
  const old=row(0,'loss'),fresh={...row(0,'clear'),provenance:{...provenance,baselineSHA:'c'}};
  const [past,now]=summarize([old,row(1,'clear'),fresh]);
  assert.equal(past.total.n,2);assert.equal(past.total.clearRate,.5);assert.equal(now.total.clearRate,1);
  assert.equal(past.total.settledGearReturned.n,1);assert.equal(past.battlesByRole.normal.n,2);
  assert.equal(past.battlesByRole.boss.winRate,null);assert.equal(past.total.fieldItems.ether,2);
  assert.throws(()=>summarize([old,old]),/Duplicate/);
  assert.equal(wilson95(0,0),null);
  assert.equal(wilson95(0,1)[0],0);
  assert.equal(wilson95(1,1)[1],1);
});
