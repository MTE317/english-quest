// Compare native save+learning resume with uninterrupted execution.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'eq-step2-resume-'));
const checkpoint=path.join(root,'checkpoint.json');
const runner=fileURLToPath(new URL('./campaign.mjs',import.meta.url));
const run=(trips,resume,profile='standard')=>{
 const env={...process.env,PROFILE:profile,MAX_TRIPS:String(trips),MAX_BATTLES:'5000',MAX_BATTLE_QUESTIONS:'400',EFFECTS:'standard'};
 delete env.CHECKPOINT;
 if(resume)env.CHECKPOINT=checkpoint;
 return spawnSync(process.execPath,[runner,'.9','resume-a'],{env,encoding:'utf8',maxBuffer:8*1024*1024});
};
function summary(r){
 assert.equal(r.status,0,r.stderr);
 const s=r.stdout.trim().split('\n').map(line=>JSON.parse(line)).findLast(x=>x.type==='summary');
 assert(s);delete s.elapsedSeconds;return s;
}
try{
 assert.equal(summary(run(2,true)).trip,2);
 const resumed=summary(run(4,true));
 const direct=summary(run(4,false));
 assert.equal(resumed.trip,4);
 assert.deepEqual(resumed,direct);
 const mismatch=run(4,true,'advanced');
 assert.notEqual(mismatch.status,0);
 assert.match(mismatch.stderr,/checkpoint policy, accuracy, seed or runner mismatch/);
 console.log('STEP2: continuous/resumed summaries match; incompatible profile rejected');
}finally{fs.rmSync(root,{recursive:true,force:true});}
