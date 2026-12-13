// Generate campaign snapshots without editing the shared campaign driver.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { OPTIONAL_SITES, OPTIONAL_ALTERNATES } from './branches-policy.mjs';

const [outDir, stars='2,3,4,5,6', samples='3', horizon='150', seedStart='1']=process.argv.slice(2);
assert(outDir&&[samples,horizon,seedStart].every(x=>Number.isSafeInteger(Number(x))&&Number(x)>0),
  'Usage: branches-capture.mjs outDir [stars=2,3,4,5,6] [samples=3] [horizon=150] [seedStart=1]');
const coverage=stars.split(',').map(Number);
const alternate=process.env.OPTIONAL_ALTERNATE==='1';
const routes=alternate?OPTIONAL_ALTERNATES:OPTIONAL_SITES;
assert(coverage.length&&new Set(coverage).size===coverage.length&&coverage.every(n=>routes[n]));
await mkdir(outDir,{recursive:true});
const source=new URL('../difficulty-design/campaign-play.mjs',import.meta.url);
const temporary=new URL('.branch-capture-'+randomUUID()+'.mjs',source);
let body=await readFile(source,'utf8');
function insert(before,after) {
  assert.equal(body.split(before).length,2,'Campaign capture hook no longer matches: '+before);
  body=body.replace(before,after);
}
insert('const routeGoals=branchAudit?', `const requestedOptional=String(get('optional-target',''));
assert(branchAudit&&[...Object.values(OPTIONAL_SITES),...Object.values(OPTIONAL_ALTERNATES)].includes(requestedOptional),'optional target must be a known verified side route');
const routeGoals=requestedOptional?['map1_well',requestedOptional]:branchAudit?`);
body="import { OPTIONAL_SITES, OPTIONAL_ALTERNATES, prepareBranchAlchemy } from '../growth-step2/branches-policy.mjs';\n"+body;
insert("  let p=plan(g,currentGoal);",`  if(currentGoal===requestedOptional&&byId.get(requestedOptional)){
    const ledger=a.optionalPreparation??={};
    prepareBranchAlchemy(data,g,byId.get(requestedOptional).rank,ledger,track);
  }
  let p=plan(g,currentGoal);`);
try {
  await writeFile(temporary,body,{flag:'wx'});
  for (const star of coverage) {
    const site=routes[star];
    const child=spawn(process.execPath,[fileURLToPath(temporary), '--public-audit','--public-branches','--case=expert',
      '--optional-target='+site,'--snapshot-sites='+site,'--samples='+samples,'--battles='+horizon,'--seed-start='+seedStart],
      {stdio:['ignore','pipe','inherit']});
    const buffers=[];
    child.stdout.on('data',chunk=>buffers.push(chunk));
    await new Promise((resolve,reject)=>{
      child.on('error',reject);
      child.on('close',status=>status===0?resolve():reject(Error('Native campaign died: '+status)));
    });
    const native=JSON.parse(Buffer.concat(buffers).toString('utf8'));
    const runs=native.results.expert.runs.map(r=>({seed:r.seedIndex, battles:r.battles,
      halt:r.censor, preparation:r.optionalPreparation??null,
      firstClear:r.milestones[2]?.battle??null,
      summaries:r.publicAudit.bosses.filter(b=>b.site===site).map(b=>({id:b.id,outcome:b.outcome??b.result,battle:b.battle,floor:b.floor})),
      states:r.bossStates}));
    const output=join(outDir,'star'+star+(alternate?'-alternate':'')+'.json');
    await writeFile(output+'.tmp',JSON.stringify({site,star,samples:Number(samples),horizon:Number(horizon),runs})+'\n');
    await rename(output+'.tmp',output);
    console.error(JSON.stringify({star,site,runs:runs.map(r=>[r.seed,r.states.length,r.firstClear,r.halt])}));
  }
} finally {
  await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});
}
