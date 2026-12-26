// Deterministic inventory of public data fetches; elapsed time is local only.
import {readFile} from 'node:fs/promises';
import {loadGameData} from '../game/js/gamedata.js';
import {loadLearningCatalog,loadWordCatalog} from '../game/js/learning-catalog.js';
import {catalogMonsters} from '../game/js/monster-catalog.js';
import assert from 'node:assert/strict';
let reads=[];
const old=globalThis.fetch;
globalThis.fetch=async input=>{
  const url=new URL(input);
  try{const file=await readFile(url);reads.push({file:url.pathname.split('/').at(-1),bytes:file.length});return new Response(file);}
  catch(error){if(error.code==='ENOENT')return new Response(null,{status:404});throw error;}
};
async function measure(load){
  reads=[];const start=performance.now(),data=await load();
  return {data,metrics:{files:reads.length,bytes:reads.reduce((s,r)=>s+r.bytes,0),ms:Math.round(performance.now()-start)}};
}
try{
  const game=await measure(loadGameData),full=await measure(loadLearningCatalog),active=await measure(loadWordCatalog);
  assert.deepEqual(active.data.lexicon,full.data.lexicon);
  console.log(JSON.stringify({game:game.metrics,fullLearning:full.metrics,activeLearning:active.metrics,
    reductionBytes:full.metrics.bytes-active.metrics.bytes,disclosedCatalogSlots:catalogMonsters(game.data).length,pageSize:48},null,2));
}finally{globalThis.fetch=old;}
