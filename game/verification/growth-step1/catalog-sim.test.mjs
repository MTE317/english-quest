import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { setup, summary, campaign } from './catalog-sim.mjs';

test('distribution uses median, nearest-rank p90, and null for no observations',()=>{
  assert.equal(summary([]),null);
  assert.deepEqual(summary([7,2,10,2]),{mean:5.25,median:4.5,p90:10});
});
const ctx=setup(await loadLiveData());
test('public scope is 45 sites and cross-star catalog IDs remain shared',()=>{
  assert.equal(ctx.sites.length,45);
  const a=campaign(ctx,638,{maxTrips:1});
  assert.deepEqual(a.map(x=>x.sites),[7,6,8,6,12,5,1]);
  assert.deepEqual(a.map(x=>x.targets),[39,29,37,45,63,33,13]);
  assert(campaign(ctx,638,{maxTrips:20}).some(x=>x.priorKills>0),'previous ★ kills should contribute where IDs are shared');
  assert(a.every(x=>x.battles>0&&x.censored&&!x.complete), 'unfinished budget-limited tracks are not read as completed');
  assert.deepEqual(a,campaign(ctx,638,{maxTrips:1}));
});
test('drops and questions are separated from catalog win counts; bounty exclusion is explicit',()=>{
  const examples=campaign(ctx,638,{maxTrips:4,includesBounty:false});
  assert.deepEqual(examples.map(x=>x.targets),[37,27,33,41,56,30,12]);
  for(const x of examples) {
    assert.equal(x.bountyBattles,0);
    assert(x.xp>=0&&x.ap>0&&x.gold>0&&x.materials>0);
    assert.equal(x.materials,Object.values(x.byMaterial).reduce((a,b)=>a+b,0));
    assert.equal(x.questions5,x.battles*5);
    assert.equal(x.questions8,x.battles*8);
  }
});
