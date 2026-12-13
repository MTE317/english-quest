import assert from 'node:assert/strict';
import test from 'node:test';
import {summarize,snapshotPairKey} from './compare-summary.mjs';
test('paired flips, timeout exclusions and P90 use observed trials only',()=>{
 const a={siteId:'x',star:1,stage:'S0',mode:'battle',enemyClass:'bounty',partySeed:1};
 const rows=[{...a,arm:'baseline',pair:'1',outcome:'loss',questions:20},{...a,arm:'tuned',pair:'1',outcome:'win',questions:15},
  {...a,arm:'baseline',pair:'2',outcome:'win',questions:10},{...a,arm:'tuned',pair:'2',outcome:'timeout',questions:100}];
 const r=summarize(rows).find(x=>x.arm==='tuned');
 assert.equal(r.wins,1);assert.equal(r.n,1);assert.equal(r.timeouts,1);assert.equal(r.flipsToWin,1);assert.equal(r.observations.questions.p90,15);
 assert.equal(r.observations.questions.pairedDifference.median,-5);
 assert.throws(()=>summarize([...rows,rows[0]]),/Duplicate/);
 assert.throws(()=>summarize(rows.slice(1)),/Missing baseline/);
});

test('two saved states from one lineage are not duplicate paired trials',()=>{
 const p={partySeed:4,stage:'S3'};
 const key=snapshotPairKey('site',p,11,'boss',23);
 assert.equal(key,snapshotPairKey('site',p,11,'boss',23));
 assert.notEqual(key,snapshotPairKey('site',p,12,'boss',23));
});
