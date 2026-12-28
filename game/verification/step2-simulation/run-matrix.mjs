// Writes isolated JSONL traces and a compact summary; no production save access.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {PROFILE_NAMES,ACCURACIES} from './policy.mjs';
const out=process.argv[2];
assert(out,'usage: node run-matrix.mjs NEW_OUTPUT_DIR [seed ...]');
fs.mkdirSync(out,{recursive:false});
const seeds=process.argv.slice(3).length?process.argv.slice(3):['screen-a'];
assert.equal(new Set(seeds).size,seeds.length);
assert(seeds.every(s=>/^[a-zA-Z0-9_-]+$/.test(s)));
const concurrency=Number(process.env.WORKERS??4);
assert(Number.isSafeInteger(concurrency)&&concurrency>0&&concurrency<=8);
const queue=seeds.flatMap(seed=>PROFILE_NAMES.flatMap(profile=>ACCURACIES.map(accuracy=>({seed,profile,accuracy}))));
const results=[];
const runner=fileURLToPath(new URL('./campaign.mjs',import.meta.url));
async function run({seed,profile,accuracy}){
 const name=[seed,profile,Math.round(accuracy*100)].join('-');
 const trace=path.join(out,name+'.jsonl'),err=path.join(out,name+'.err');
 const fd=fs.openSync(trace,'wx'),ef=fs.openSync(err,'wx');
 const env={...process.env,PROFILE:profile,MAX_TRIPS:process.env.MAX_TRIPS??'8',MAX_BATTLES:process.env.MAX_BATTLES??'5000'};
 delete env.CHECKPOINT;
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[runner,String(accuracy),seed],{env,stdio:['ignore',fd,ef]});
  child.once('error',reject);child.once('close',resolve);
 }).finally(()=>{fs.closeSync(fd);fs.closeSync(ef);});
 const rows=fs.readFileSync(trace,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
 const s=rows.findLast(r=>r.type==='summary'),last=rows.findLast(r=>r.type==='trip');
 const result={seed,profile,accuracy,exit:code,cutoff:s?.cutoff??(rows.some(r=>r.type==='blocked')?'watchdog':'error'),baselineSHA:s?.baselineSHA??last?.baselineSHA,runnerSHA:s?.runnerSHA??last?.runnerSHA,engineTrees:s?.config?.engineTrees,trip:s?.trip??last?.trip??0};
 if(s){
  const t=s.totals;
  Object.assign(result,{reached:s.reached,complete:s.complete,questions:t.questions,correct:t.correct,battles:t.battles,wins:t.wins,clears:t.clears,defeats:t.defeats,wipes:t.wipes??0,retreats:t.retreats,blocked:t.blockedActions??0,gold:s.gold,lvs:s.lvs,weapons:s.weapon.map(x=>x.star),discovered:s.discovered,regions:s.regions,spend:{shop:t.shop,enhance:t.enhance,effects:t.effects,habitat:t.habitat},gearLoot:t.gearLoot,apSpend:t.apSpend??0,retreatCauses:rows.filter(r=>r.retreatCause).map(r=>r.retreatCause)});
 }
 results.push(result);
 console.log(JSON.stringify(result));
}
await Promise.all(Array.from({length:Math.min(concurrency,queue.length)},async()=>{while(queue.length)await run(queue.shift());}));
results.sort((a,b)=>a.seed.localeCompare(b.seed)||PROFILE_NAMES.indexOf(a.profile)-PROFILE_NAMES.indexOf(b.profile)||b.accuracy-a.accuracy);
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify({kind:'bounded-screening',limits:{trips:Number(process.env.MAX_TRIPS??8),battles:Number(process.env.MAX_BATTLES??5000),questionsPerBattle:Number(process.env.MAX_BATTLE_QUESTIONS??400)},effectMode:process.env.EFFECTS??'standard',results},null,2)+'\n');
if(results.some(r=>r.exit!==0||r.blocked>0))process.exitCode=1;
