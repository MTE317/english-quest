import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthCases, observableBattle, growthRetreat } from './sim-policy.mjs';

test('the three arms share accuracy and abstain from diary, old aptitude and incense', () => {
  assert.deepEqual(Object.keys(growthCases), ['beginner','standard','expert']);
  for (const arm of Object.values(growthCases)) {
    assert.equal(arm.rate,.8); assert.equal(arm.hours,0);
    assert.equal(arm.jobs,false); assert.equal(arm.incense,false);
  }
});
test('neutral estimate on unknown affinities, no destructive change to real enemy', () => {
  const game={catalog:{affinities:{e:{elements:['fire','dark']},f:{scanned:true}}}};
  const foe={monsterId:'e',weak:['fire','ice'],resist:['light'],immune:['dark'],def:7,res:8,str:9,mag:10};
  const scanned={...foe,monsterId:'f'};
  const battle={enemies:[foe,scanned]};
  const [seen,seenScan]=observableBattle(game,battle,'standard').enemies;
  assert.deepEqual([seen.weak,seen.resist,seen.immune],[['fire'],[],['dark']]);
  assert.deepEqual([seenScan.weak,seenScan.resist,seenScan.immune],[['fire','ice'],[],[]]);
  assert.deepEqual([seen.def,seen.res,seen.str,seen.mag],[0,0,0,0]);
  assert.deepEqual(foe.weak,['fire','ice']); assert.equal(foe.def,7);
  assert.deepEqual(observableBattle(game,battle,'beginner').enemies[0].weak,[]);
});
test('resource protection differs without forcing a retreat when a beginner has no gear', () => {
  const game={party:[],items:{}}, run={backpack:{gear:[]}};
  assert.equal(growthRetreat({},game,run,'beginner',3),false);
  assert.equal(growthRetreat({},game,run,'standard',3),true);
});
