import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCsv} from '../../js/csv.js';
const csv=f=>parseCsv(readFileSync(new URL(f,import.meta.url),'utf8')).rows;
const sites=csv('roster-sites.csv'), roster=csv('roster-placements.csv'), variants=csv('encounter-candidates.csv');
assert.equal(sites.length,45);
assert.equal(roster.length,319);
assert.equal(new Set(roster.map(r=>r.id)).size,236);
assert.equal(variants.length,roster.length);
for(const row of variants){
 const star=+row.star;
 assert(+row.draft_lv>=star*10-9&&+row.draft_lv<=star*10,JSON.stringify(row));
 for(const k of ['hp','mp','str','mag','def','res','spd','exp','ap'])
   assert(row['live_'+k]!==''&&row['draft_'+k]!==''&&Number.isFinite(+row['live_'+k])&&Number.isFinite(+row['draft_'+k])&&+row['draft_'+k]>=0);
}
assert.equal(variants.filter(r=>r.reason.includes('仮想基準')).length,7);
assert.equal(csv('economy-progression.csv').length,7*4*5);
assert.equal(csv('economy-supply.csv').length,7*5);
assert.equal(csv('economy-journal.csv').length,11*3*7);
const fixed=csv('fixed-results.csv');
for(let star=1;star<=7;star++)for(const boss of ['current','provisional']){
 const r=fixed.filter(row=>+row.star===star&&row.boss===boss&&+row.accuracy===.8&&row.party==='reference');
 assert.equal(r.length,6);
 assert(r.every(x=>+x.n>=200));
}
console.log('Seven bands, 45 sites and 319 paired projections; fixed matrix and resource tables complete.');
