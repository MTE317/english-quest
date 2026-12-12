import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audit } from './audit.mjs';
import { run } from './engine-replay.mjs';
import { makePairedAdapter } from './partial-pair-adapter.mjs';

test('reconcile all #514 authored profiles, proposed skill IDs, AP costs, and gear rows',()=>{
  const r=audit();
  assert.deepEqual(r.counts,{profiles:18,gearCases:126,distinctSelectedDesigns:197,unmappedSelectedOccurrences:59});
  assert(r.gearCases.every(g=>g.weight<=g.cap&&g.notes.length===0));
  assert(r.evidence.every(p=>p.notes.every(n=>n[0]==='design_gear_condition_unresolved')));
  assert(r.evidence.some(r=>r.notes.length));
});
test('unknown #514 loadout never silently uses the fixed comparator',async()=>{
  await assert.rejects(run({buildId:'normal'}),/integrated adapter/);
  await assert.rejects(run({buildId:'normal',adapter:makePairedAdapter('partial')}),/not executable/);
});
test('paired battle enters Stage 7 only intentionally, and real foes remain equal',async()=>{
  const opts={stars:[1],scopes:['boss','count8','bounty','midboss'],samples:1,accuracy:[1]};
  const live=await run({...opts,adapter:makePairedAdapter('control')});
  const partial=await run({...opts,adapter:makePairedAdapter('partial')});
  assert.equal(live.rows.length,opts.scopes.length);
  assert.equal(partial.rows.length,opts.scopes.length);
  assert.equal(live.generation,'paired-live-control');
  assert.equal(partial.generation,'stage7-partial-bridge');
  assert.deepEqual(live.rows.map(x=>x.enemies),partial.rows.map(x=>x.enemies));
  assert.equal(partial.rows.find(x=>x.scope==='count8').enemies[0].length,8);
  assert(partial.rows.some(x=>x.battles[0].actions>0));
});
