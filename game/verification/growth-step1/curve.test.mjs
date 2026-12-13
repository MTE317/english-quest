import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCurve, xpLevel, evaluateCampaign, summarize } from './curve.mjs';

test('cumulative EXP and inverse agree at both sides of the level boundary',()=>{
 const c=buildCurve(99,l=>10*l);
 assert.deepEqual(c.slice(1,5),[0,10,30,60]);
 assert.equal(xpLevel(0,c),1);assert.equal(xpLevel(29,c),2);assert.equal(xpLevel(30,c),3);
 assert.equal(xpLevel(c[99]+500,c),99);
});
test('arrival statistics omit unobserved stars and keep their denominators',()=>{
 const c=buildCurve(99,l=>10*l);
 const input={seedStart:4,results:{public80:{runs:[{}, {firstByStar:{1:{site:'a',battle:1,questions:0,party:[{lv:1,xp:0,ap:20,equipment:{weapon:{star:1,enh:0}}}]}}}]}}};
 const row=evaluateCampaign(input,{current:c})[0];
 assert.equal(row.trialCount,2);assert.equal(row.stars[0].arrivals[0].seed,5);
 assert.equal(row.stars[0].arrivals[0].weaponLocalTier,1);
 assert.equal(row.stars[1].lv,null);
 assert.equal(summarize([1,3]).median,2);
});
