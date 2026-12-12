import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {run} from '../new-combat-builds/engine-replay.mjs';
import {makePairedAdapter} from '../new-combat-builds/partial-pair-adapter.mjs';
const source=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-affinity-20261212/proposed-affinity.json',import.meta.url),'utf8'));
assert.equal(source.designOnly,true);
const byId=source.enemies, facets=['weak','resist','strongWeak','immune'];
const missingCandidates=new Set(),changed=new Set();

function applyAffinity(enemies,data){
  for(const foe of enemies){
    const row=byId[foe.monsterId];
    if(!row){missingCandidates.add(foe.monsterId);continue;}
    for(const key of facets){
      assert(Array.isArray(row[key])&&row[key].every(s=>data.elements.has(s)),foe.monsterId);
    }
    assert(row.status&&Object.entries(row.status).every(([k,v])=>data.statusEffects.has(k)&&['★','◎','〇','△','×'].includes(v)),foe.monsterId);
    const before=facets.map(k=>foe[k]);
    const after=facets.map(k=>row[k]);
    if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(foe.statusAffinity)!==JSON.stringify(row.status))
      changed.add(foe.monsterId);
    for(const key of facets)foe[key]=[...row[key]];
    foe.statusAffinity={...row.status};
  }
  return enemies;
}

const common={stars:[1,2,3,4,5,6,7],scopes:['normal','boss'],accuracy:[.65,.8,.95],samples:2};
const keys=['control','player','affinity','both'];
const arms=await Promise.all(keys.map(k=>run({...common,
  adapter:makePairedAdapter(k==='player'||k==='both'?'partial':'control'),
  encounterTransform:k==='affinity'||k==='both'?applyAffinity:null})));
const sum=(a,k)=>a.reduce((n,b)=>n+b[k],0);
const sample=r=>({outcome:r.outcome,questions:sum(r.battles,'questions'),rounds:sum(r.battles,'rounds'),
  damageTaken:sum(r.battles,'damageTaken'),healed:sum(r.battles,'healed'),spentMpNet:sum(r.battles,'spentMpNet'),
  dealt:sum(r.battles,'damage'),weakHits:sum(r.battles,'weakHits'),controlNew:sum(r.battles,'controlNew')});
const pairs=arms[0].rows.map((a,i)=>{
  const r=arms.map(x=>x.rows[i]);
  for(const b of r)for(const f of ['star','scope','site','seed','accuracy','enemies','loadout'])
    assert.deepEqual(b[f],a[f],'different comparison input: '+f);
  assert.deepEqual(r[0].start,r[2].start);
  assert.deepEqual(r[1].start,r[3].start);
  return {star:a.star,scope:a.scope,seed:a.seed,accuracy:a.accuracy,results:Object.fromEntries(keys.map((k,j)=>[k,sample(r[j])]))};
});
assert(arms.every(a=>a.rows.length===pairs.length&&a.missing.length===0));
const summary=Object.fromEntries(keys.map(k=>{
  const r=pairs.map(p=>p.results[k]);
  return [k,{clears:r.filter(x=>x.outcome==='clear').length,questions:sum(r,'questions'),
    rounds:sum(r,'rounds'),damageTaken:sum(r,'damageTaken'),healed:sum(r,'healed'),
    spentMpNet:sum(r,'spentMpNet'),weakHits:sum(r,'weakHits'),controlNew:sum(r,'controlNew')}];
}));
const contrasts=[['control','affinity'],['control','player'],['player','both'],['affinity','both']].map(([before,after])=>{
  return {before,after,winChanges:pairs.filter(p=>p.results[before].outcome!==p.results[after].outcome).length,
    byStar:Object.fromEntries(common.stars.map(star=>[star,pairs.filter(p=>p.star===star).reduce((n,p)=>
      n+p.results[after].questions-p.results[before].questions,0)]))};
});
console.log(JSON.stringify({common,coverage:{groups:pairs.length,battles:pairs.length*arms.length,
  changedSample:[...changed].sort(),uncoveredIds:[...missingCandidates].sort()},summary,contrasts,pairs},null,2));
