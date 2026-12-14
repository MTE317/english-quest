// This selects voluntary evaluator policies, never changes browser behavior.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const [policy,profile='standard',first='1',count='1',limit='240']=process.argv.slice(2);
assert(['observe','early-feather','prepared-feather'].includes(policy));
const base=new URL('../difficulty-step7/campaign-run.mjs',import.meta.url);
const tmp=new URL('./.step16-carry-'+randomUUID()+'.mjs',base);
const source=await readFile(base,'utf8');
const old="if(mode==='retreat')body=body.replace(nativeFlag,nativeFlag+\",'--step2-gear-flow=early-feather'\");";
assert.equal(source.split(old).length,2);
const fresh=source.replace(old,`body=body.replace(nativeFlag,nativeFlag+\",'--step2-gear-flow=${policy}'\");`);
await writeFile(tmp,fresh,{flag:'wx'});
try{
  // STEP7 B keeps ordinary paid preparations active across all policies.
  const p=spawn(process.execPath,[fileURLToPath(tmp),profile,first,count,limit,'80','0','balanced','B'],{stdio:'inherit'});
  assert.equal(await new Promise((ok,fail)=>{p.once('error',fail);p.once('close',ok);}),0);
}finally{await unlink(tmp);}
