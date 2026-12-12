import assert from 'node:assert/strict';
import {run} from '../new-combat-builds/engine-replay.mjs';
import {makePairedAdapter} from '../new-combat-builds/partial-pair-adapter.mjs';

// Same player prototype in both arms. Only the incoming formula changes.
const config={stars:[1,2,3,4,5,6,7],scopes:['normal','boss'],accuracy:[.8],samples:1};
const baseline=await run({...config,adapter:makePairedAdapter('partial')});
const split=await run({...config,adapter:makePairedAdapter('partial',{enemySplit:true})});
assert.deepEqual(baseline.missing,split.missing);
const trials=baseline.rows.map((a,i)=>{
  const b=split.rows[i];
  for(const f of ['star','site','scope','seed','enemies','loadout','start'])
    assert.deepEqual(a[f],b[f],'different comparison input: '+f);
  const measure=r=>({outcome:r.outcome,questions:r.battles.reduce((sum,x)=>sum+x.questions,0),remainingHP:r.end.hp, damageTaken:r.battles.reduce((sum,x)=>sum+x.damageTaken,0)});
  return {star:a.star,site:a.site,scope:a.scope,seed:a.seed,baseline:measure(a),split:measure(b)};
});
console.log(JSON.stringify({config,missing:baseline.missing,trials},null,2));
