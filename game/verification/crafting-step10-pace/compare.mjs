// Compare exact result sets, ignoring provenance/elapsed runtime (never raw
// resource/recipe deltas). Both inputs must be completed model runs.
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';
import assert from 'node:assert/strict';
const [a,b,out]=process.argv.slice(2);assert.ok(a&&b&&out,'compare <baseline-dir> <final-dir> <json>');
const read=(dir,file)=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,file))));
const first=read(a,'pace-raw.json.gz'),last=read(b,'pace-raw.json.gz'),oldBoss=read(a,'boss-targeted.json.gz'),newBoss=read(b,'boss-targeted.json.gz');
assert.equal(first.salt,last.salt);assert.equal(oldBoss.bossTrials,newBoss.bossTrials);assert.equal(oldBoss.maxBoss,newBoss.maxBoss);
function rowsDiff(rowsA,rowsB,key){
 const aa=new Map(rowsA.map(r=>[key(r),r])),bb=new Map(rowsB.map(r=>[key(r),r]));assert.equal(aa.size,rowsA.length);assert.equal(bb.size,rowsB.length);
 let onlyA=0,onlyB=0,identical=0,changed=0;const changedKeys=[];
 for(const [k,r] of aa){if(!bb.has(k)){onlyA++;continue;}if(JSON.stringify(r)===JSON.stringify(bb.get(k)))identical++;else{changed++;changedKeys.push(k);}}
 for(const k of bb.keys())if(!aa.has(k))onlyB++;
 return {baseline:aa.size,final:bb.size,identical,changed,onlyA,onlyB,changedKeys};
}
const result={baseline:first.sha,final:last.sha,boss:rowsDiff(oldBoss.rows,newBoss.rows,r=>r.id),site:rowsDiff(first.siteRows,last.siteRows,r=>[r.site,r.trial,r.arm,r.trip].join('|')),region:rowsDiff(first.regionRows,last.regionRows,r=>[r.star,r.trial,r.trip].join('|')),gearFirstAffordability:rowsDiff(first.routeTimes,last.routeTimes,r=>[r.star,r.trial,r.id].join('|')),magicFirstAffordability:rowsDiff(first.stoneTimes,last.stoneTimes,r=>[r.star,r.trial,r.id].join('|'))};
fs.writeFileSync(out,JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
