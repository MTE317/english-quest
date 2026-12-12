import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareWindow } from './ex-window-check.mjs';

const expected=JSON.parse(readFileSync(new URL('./ex-window-results.json',import.meta.url),'utf8'));
test('one paired EX100 decision uses the same current authored boss AoE',async()=>{
  const rows=await compareWindow();
  assert.deepEqual(rows,expected);
  const low=rows.filter(x=>x.hpFraction===.15);
  assert.equal(low.find(x=>x.choice==='healEarly').livingAfterFollowUp,6);
  assert.equal(low.find(x=>x.choice==='guard').koBeforeFollowUp,1);
  assert.equal(low.find(x=>x.choice==='saveThenHeal').koBeforeFollowUp,2);
  assert(low.find(x=>x.choice==='guard').hpDamage<low.find(x=>x.choice==='saveThenHeal').hpDamage);
});
