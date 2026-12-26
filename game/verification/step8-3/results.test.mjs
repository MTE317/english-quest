import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
async function raw(name){
 const url=new URL('./results/'+name,import.meta.url);
 try{return await readFile(url,'utf8')}catch(e){if(e.code!=='ENOENT')throw e;return gunzipSync(await readFile(new URL(url.href+'.gz'))).toString();}
}
const json=async name=>JSON.parse(await raw(name));
const lines=async name=>(await raw(name)).trim().split('\n').map(JSON.parse);
const sum=(rows,fn)=>rows.reduce((a,x)=>a+fn(x),0);
test('early natural candidate/control: all eight stage completions and ledgers',async()=>{
 for(const id of ['317-.8-three','317-1-three','811-.8-current','811-.8-three']){
  const rr=await lines('early-'+id+'.jsonl');
  assert.deepEqual(rr.map(r=>r.star),[1,2]);
  for(const r of rr){assert.equal(r.stop,'stage-complete');assert(r.bossDone);assert(r.endLevel>=r.star*10);
   for(const k of Object.keys(r.start))assert.equal(r.end[k],r.start[k]+sum(Object.values(r.flow),f=>f[k]??0));
  }
  if(id.endsWith('three'))assert.equal(sum(rr,r=>r.itemsUsed.hi_revive_salts??0),0);
 }
});
test('revive candidate actual purchases, field/battle, and fixed-item compatibility issue',async()=>{
 const aa=await json('revive.json');assert.equal(aa.length,6);
 for(const [i,r] of aa.entries()){
  assert.equal(r.price,[300,1000,5000][i%3]);
  assert.equal(r.fieldHp,Math.max(1,Math.round(r.maxHp*[.1,.3,1][i%3])));
  if(r.stage==='start')assert.equal(r.battleHp,r.fieldHp);
  assert.equal(r.trioRecognized,i%3!==1);assert.equal(r.civicRecognized,i%3!==1);
 }
});
test('fixed-site matrix all 43 sites, 516 rows, exact two-star loss and complete ★5 chain',async()=>{
 const aa=await lines('matched-fresh.jsonl');assert.equal(aa.length,516);assert.equal(new Set(aa.map(r=>r.site)).size,43);
 const old=aa.filter(r=>r.mode==='old-100'&&r.role==='boss');
 assert.equal(old.length,66);assert.equal(old.filter(r=>r.outcome==='win').length,0);
 for(const mode of ['same-100','same-80'])assert.equal(aa.filter(r=>r.mode===mode&&['normal','strong'].includes(r.role)&&r.outcome==='win').length,126);
 const chain=await lines('matched-sites.jsonl');assert.equal(chain.length,72);assert(chain.every(r=>r.star===5));assert.equal(new Set(chain.map(r=>r.site)).size,15);
 const count=mode=>chain.filter(r=>r.mode===mode&&r.ending==='clear').length;
 assert.deepEqual([count('same-100'),count('same-80'),count('old-100')],[29,23,0]);
 const road=await lines('road-tuning.jsonl');assert.equal(road.length,16);
 for(const site of ['S5-8','S5-12'])assert.equal(road.filter(r=>r.site===site&&r.mode==='same-80'&&r.ending==='clear').length,road.filter(r=>r.site===site&&r.mode==='road-hp90'&&r.ending==='clear').length);
});
test('boss comparisons 768 paired trials and independent confirmation',async()=>{
 const a=await lines('boss-tuning.jsonl'),b=await lines('boss-extended.jsonl'),c=await lines('boss-confirm.jsonl');
 assert.deepEqual([a.length,b.length,c.length],[384,192,192]);
 const wins=(site,gear,candidate,accuracy)=>c.filter(x=>x.site===site&&x.gear===gear&&x.candidate===candidate&&x.accuracy===accuracy&&x.outcome==='win').length;
 assert.deepEqual([1,.9,.8].map(x=>wins('S10-1','rare+3','A',x)),[2,1,0]);
 assert.deepEqual([1,.9,.8].map(x=>wins('S10-1','rare+3','E',x)),[6,6,2]);
 assert.deepEqual([1,.9,.8].map(x=>wins('S12-7','epic+5','F',x)),[5,5,5]);
 const key=r=>[r.site,r.gear,r.candidate,r.accuracy,r.seed].join('/');
 assert.equal(new Set(c.map(key)).size,c.length);
 for(const rows of [a,b,c])assert(rows.every(r=>['win','loss','timeout'].includes(r.outcome)));
});
test('alchemy reservation replay and target gear observations',async()=>{
 const aa=await json('incense-reserve.json'),rec=await json('recommend.json');
 assert.equal(aa.length,96);assert.equal(rec.length,10);
 const spend=mode=>sum(aa.filter(r=>r.mode===mode&&r.case!=='none'),r=>r.rawManaBefore-r.rawManaAfter);
 assert.deepEqual(['current','essence-1','essence-1-reserve'].map(spend),[145,119,62]);
 const changed=rec.filter(r=>r.variants.some(v=>v.mode==='target')).flatMap(r=>{
  const [a,b]=r.variants;return a.members.map((m,i)=>({m,n:b.members[i],target:r.target}));
 });
 assert(changed.some(({m,n,target})=>target===8&&m.weapon===6&&n.weapon===7));
 assert(changed.some(({m,n,target})=>target===12&&m.weapon===10&&n.weapon===11));
});
test('72 arena trials, natural/supplies/trained; 4 real-copied transactions and AP ledgers',async()=>{
 const aa=await lines('arena.jsonl');assert.equal(aa.length,72);
 const wins=mode=>aa.filter(r=>r.mode===mode&&r.outcome==='win').length;
 assert.deepEqual(['natural','supplies','trained'].map(wins),[5,20,19]);
 const bb=await json('transactions.json');assert.equal(bb.length,4);
 for(const r of bb){
  for(const section of [r.enchant,r.multiJob])for(const [k,n] of Object.entries(section.start))assert.equal(n-section.end[k],section.spend[k]);
  assert.equal(r.multiJob.available,35);
  assert.equal(sum(r.multiJob.members,m=>m.changes.length),18);
  assert(sum(r.multiJob.members,m=>m.apEnd)<50);
  assert.equal(sum(r.enchant.weapons,w=>w.spend.gold),r.enchant.spend.gold);
 }
});
