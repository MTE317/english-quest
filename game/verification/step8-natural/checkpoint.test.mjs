import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const campaign=fileURLToPath(new URL('./campaign.mjs',import.meta.url));
const memo=fileURLToPath(new URL('../champion-arena/memoize.mjs',import.meta.url));
test('town checkpoint restores both game and learning ledgers without replaying a run',()=>{
  const dir=mkdtempSync(join(tmpdir(),'eq-step8-'));
  try{
    const path=join(dir,'state.json');
    const execute=(runs,stateFile='')=>{
      const result=spawnSync(process.execPath,['--import',memo,campaign],{encoding:'utf8',timeout:120000,env:{...process.env,SEED:'317',ACCURACY:'1',INCENSE:'standard',RECOVERY:'efficient',PROFILE:'standard',ROUTE_POLICY:'adaptive',BATCH_LEARNING:'1',LAST_STAR:'1',MAX_RUNS:String(runs),STATE_FILE:stateFile}});
      assert.equal(result.status,0,result.stderr??String(result.error));
      return JSON.parse(result.stdout.trim());
    };
    execute(1,path);
    assert.deepEqual(execute(2,path),execute(2));
  }finally{rmSync(dir,{recursive:true,force:true});}
});
