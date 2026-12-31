// Paired site/seed/milestone comparisons. Reject unmatched or duplicate rows.
// Put distinct engine builds in separate arguments (one gzip/JSONL each).
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const [beforeFile,afterFile,beforeMode='none',afterMode='none']=process.argv.slice(2);
assert(beforeFile&&afterFile,'before and after JSONL(.gz) required');
const key=r=>[r.site,r.star,r.trip,r.seed0,r.seed,r.bounty].join('/');
function read(path,mode){const raw=readFileSync(path);const rows=(path.endsWith('.gz')?gunzipSync(raw):raw).toString().trim().split('\n').filter(Boolean).map(JSON.parse).filter(r=>r.mode===mode);
  const map=new Map();for(const r of rows){assert.equal(r.kind,'conditional-repeat');assert(!map.has(key(r)),`duplicate ${key(r)}`);map.set(key(r),r);}assert(map.size);return map;
}
const before=read(beforeFile,beforeMode),after=read(afterFile,afterMode);
assert.deepEqual([...before.keys()].sort(),[...after.keys()].sort(),'unmatched pairs; do not silently compare differing populations');
const keys=[...before.keys()];
const groups=new Map();for(const k of keys){const r=before.get(k),g=`${r.star}/${r.trip}`;if(!groups.has(g))groups.set(g,[]);groups.get(g).push(k);}
const fns={gear:r=>r.gearDistribution.count,coverage:r=>r.coverage.rate,acquiredCoverage:r=>r.coverage.acquiredRate,quality1Coverage:r=>r.coverage.quality1Rate,
  weapons:r=>r.coverage.weapons,body:r=>r.coverage.body,materialsEarned:r=>r.materialsEarnedCount,materialsBalance:r=>r.materialsBalanceCount,materialsSpent:r=>r.materialsSpentCount,
  craft:r=>r.craft.minted,netGold:r=>r.netGold,XP:r=>r.experience/6,AP:r=>r.ap/6,lootSearchUses:r=>r.lootSearchUses};
const h=['star','trip','pairs','sites','beforeMode','afterMode','beforeSHAs','afterSHAs',...Object.keys(fns).flatMap(x=>[x+'_before',x+'_after',x+'_delta'])];console.log(h.join(','));
for(const ks of [...groups.values()].sort((a,b)=>before.get(a[0]).star-before.get(b[0]).star||before.get(a[0]).trip-before.get(b[0]).trip)){
  const r=before.get(ks[0]),a=ks.map(k=>before.get(k)),b=ks.map(k=>after.get(k)),mean=(rs,f)=>rs.reduce((n,x)=>n+f(x),0)/rs.length;
  console.log([r.star,r.trip,ks.length,new Set(a.map(x=>x.site)).size,beforeMode,afterMode,[...new Set(a.map(x=>x.baselineSHA))].join(';'),[...new Set(b.map(x=>x.baselineSHA))].join(';'),
    ...Object.values(fns).flatMap(f=>{const x=mean(a,f),y=mean(b,f);return[x,y,y-x].map(v=>Number(v.toFixed(5)));})].join(','));
}
