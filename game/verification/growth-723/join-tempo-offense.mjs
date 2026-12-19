import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [, , base, candidate, out]=process.argv;
const read=path=>readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);
const key=({site,party,seed,accuracy,group})=>JSON.stringify([site,party,seed,accuracy,group]);
const baseline=read(base), alternate=read(candidate), paired=new Map(alternate.map(r=>[key(r),r]));
assert(baseline.length>0);
assert.equal(baseline.length,paired.size);
const rows=baseline.map(r=>{
  const next=paired.get(key(r));
  assert(next,'unmatched legal departure or seed');
  assert.equal(r.offense,'current');assert.equal(next.offense,'pr753');
  return {site:r.site,party:r.party,stage:r.stage,accuracy:r.accuracy,group:r.group,seed:r.seed,
    control:r.variants[1],hp:r.variants[0.88],power:next.variants[1],both:next.variants[0.88]};
});
assert(rows.some(r=>r.hp.changedEnemies>0&&r.both.changedEnemies>0));
writeFileSync(out,rows.map(r=>JSON.stringify(r)).join('\n')+'\n');
