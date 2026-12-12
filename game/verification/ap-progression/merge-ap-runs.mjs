// Merge completed files from separately scheduled runs and preserve each seed index.
// Example: node merge-ap-runs.mjs main.json sensitivity-65.json > combined.json
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cases={};
for(const file of process.argv.slice(2)){
 const raw=JSON.parse(readFileSync(file,'utf8'));
 for(const [id,{runs,summary,...opts}] of Object.entries(raw.results)){
  const group=cases[id]??={...opts,runs:[]};
  assert.equal(group.rate,opts.rate);
  assert.equal(group.hours,opts.hours);
  for(const [i,run] of runs.entries()){
   const seedIndex=run.seedIndex??raw.seedStart+i;
   assert(!group.runs.some(x=>x.seedIndex===seedIndex),'duplicate paired seed in '+id);
   group.runs.push({...run,seedIndex});
  }
  group.runs.sort((a,b)=>a.seedIndex-b.seedIndex);
 }
}
console.log(JSON.stringify({results:cases}));
