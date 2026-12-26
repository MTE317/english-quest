// Independent town-state copies. Compare legal recommendations for the next actual tier.
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {equipRecommended,gearDef} from '../../js/character.js';
import {weaponStarFactor,armorStarFactor} from '../../js/early-encounter-balance.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
const work=resolve(process.argv[2]??'.'),out=resolve(process.argv[3]??'.'),complete=process.argv.includes('--complete');
const data=await loadLiveData();
const cases=['1-standard','.9-standard','.8-standard','1-none'];
const ids=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid).sort();
function summarize(g,target){
  return g.party.map(m=>{
    const star=k=>m.equip[k]?gearDef(data,m.equip[k]).star:1;
    return {job:m.job,weapon:star('weapon'),body:star('body'),head:star('head'),arm:star('arm'),attack:weaponStarFactor(target,star('weapon')),armor:armorStarFactor(target,star('body'),star('head'),star('arm'))};
  });
}
const all=[],cache=new Map();
const cacheFile=process.env.GEAR_CACHE;
if(cacheFile)try{for(const x of JSON.parse(gunzipSync(await readFile(cacheFile))))cache.set(x.case+':'+x.star,x);}catch(e){if(e.code!=='ENOENT')throw e;}
for(const c of cases)for(let star=2;star<=12;star++){
  let cp,sourceSha;
  try{const raw=await readFile(resolve(work,'step85-boundaries',c,'star'+star+'.state'));sourceSha=createHash('sha256').update(raw).digest('hex');cp=JSON.parse(raw);}
  catch(e){if(!complete&&e.code==='ENOENT')continue;throw e;}
  assert.equal(cp.star,star+1);assert.equal(cp.row,null);
  const previous=cache.get(c+':'+star);if(previous?.sourceSha===sourceSha){all.push({...previous,targetStar:Math.min(12,star+1)});continue;}
  const save=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']);assert.equal(save.run,null);
  const g=save.game,target=Math.min(12,star+1);
  const v={case:c,star,targetStar:target,sourceSha,before:summarize(g,target)};
  for(const mode of ['default','target']){
    const copy=structuredClone(g);
    for(const m of copy.party)equipRecommended(data,copy,m,mode==='target'?{targetStar:target}:{});
    assertExpeditionWeight(data,copy);assert.deepEqual(ids(copy),ids(g));assert.equal(copy.gold,g.gold);
    v[mode]=summarize(copy,target);
  }
  all.push(v);
}
const count=(group,k,fn)=>group.reduce((n,x)=>n+x[k].filter(fn).length,0);
const stats={checkpoints:all.length,weaponGapBefore:count(all,'before',m=>m.attack<1),weaponGapDefault:count(all,'default',m=>m.attack<1),weaponGapTarget:count(all,'target',m=>m.attack<1),armorImproved:all.reduce((n,x)=>n+x.target.filter((m,i)=>m.armor<x.default[i].armor-1e-9).length,0),armorWorsened:all.reduce((n,x)=>n+x.target.filter((m,i)=>m.armor>x.default[i].armor+1e-9).length,0)};
if(cacheFile)await writeFile(cacheFile,gzipSync(JSON.stringify(all)));
if(complete){assert.equal(all.length,44);await writeFile(resolve(out,'gear-check.json.gz'),gzipSync(JSON.stringify({stats,all})));}
console.log(JSON.stringify(stats));
