import assert from 'node:assert/strict';
import { run } from './engine-replay.mjs';
import { makePairedAdapter } from './partial-pair-adapter.mjs';
const arg=Object.fromEntries(process.argv.slice(2).map(s=>s.slice(2).split('=')));
const inputs={stars:(arg.stars??'1,2,3,4,5,6,7').split(',').map(Number),
  scopes:(arg.scopes??'normal,boss,expedition').split(','),
  accuracy:(arg.accuracy??'.65,.8,.95,1').split(',').map(Number),
  quality:arg.quality??'rare',enhancement:Number(arg.enhancement??0),samples:Number(arg.samples??4)};
const sum = xs=>xs.reduce((s,x)=>s+x,0);
const both = [];
for(const mode of ['control','partial']){
  const result=await run({...inputs,adapter:makePairedAdapter(mode)});
  both.push(result);
  console.error(mode+' finished '+result.rows.length+' paired cases');
}
assert.equal(both[0].rows.length,both[1].rows.length);
assert.deepEqual(both[0].missing,both[1].missing);
const differences=[];
const metrics = r => [r.outcome==='clear'?1:0,
  sum(r.battles.map(b=>b.questions)),sum(r.battles.map(b=>b.spentMpNet)),
  sum(r.battles.map(b=>b.damage)),sum(r.battles.map(b=>b.damageTaken)),
  sum(r.battles.map(b=>b.healed)),r.end.hp,r.end.mp];
for(const [i,b] of both[0].rows.entries()){
  const a=both[1].rows[i];
  for(const key of ['star','scope','seed','accuracy','enemies']) assert.deepEqual(a[key],b[key],key);
  const x=metrics(b),y=metrics(a);
  differences.push({star:b.star,scope:b.scope,seed:b.seed,accuracy:b.accuracy,delta:y.map((v,j)=>v-x[j])});
}
console.log(JSON.stringify({inputs,deltaColumns:['clear','questions','netSpendMp','damage','damageTaken','healed','endHp','endMp'],differences,both}));
