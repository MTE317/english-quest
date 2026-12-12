import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const probe=fileURLToPath(new URL('./probe-decisions.mjs',import.meta.url));
const r=JSON.parse(execFileSync(process.execPath,[probe],{encoding:'utf8'}));

test('six candidate probes keep acquisition and combat bounds separate',()=>{
  assert.match(r.scope,/no battle simulation/);
  assert.equal(r.weight.total,126);
  assert.equal(r.weight.over,0);
  const magic=r.magic.find(x=>x.gear===.25&&x.skill==='魔力集中'&&x.mode==='noCostIfCapped');
  assert.equal(magic.marginal,0);
  assert.equal(magic.extraMpFraction,0);
  assert.equal(r.heal.find(x=>x.mode==='cap150'&&!x.periodic).actual,500);
  assert.equal(r.heal.find(x=>x.mode==='overflowBarrier'&&!x.periodic).barrier,43);
});

test('finite MP budget and additional action model cannot refresh themselves',()=>{
  assert.deepEqual(r.extremes.generationExhaustion,[150,150,0]);
  assert.equal(r.extremes.exFromUltimate,0);
  assert.equal(r.extremes.followFirst,true);
  assert.equal(r.extremes.followDuplicate,false);
  assert.equal(r.extremes.recursiveFollow,false);
  assert.equal(r.mp.find(x=>x.mode==='perExpedition').generatedUnderTwoDeficits,300);
  assert.equal(r.extremes.firstBossControlChanceFromSix,.511);
});
