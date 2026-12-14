import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const original=new URL('../job-role-audit/measure.mjs',import.meta.url);
const temp=new URL('.step10-role-'+randomUUID()+'.mjs',original);
const old="assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v2');";
let src=await readFile(original,'utf8');
assert.equal(src.split(old).length,2,'review job harness seam');
src=src.replace(old,"assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v3');");
assert.equal(src.split('report={profile,').length,2);
src=src.replace('report={profile,','report={runtime:process.env.EQ10_RUNTIME,scope:"controlled fixtures, not earned progression",profile,');
const seed=process.env.EQ10_SEED_BASE;
if(seed!==undefined){
 assert(/^[1-9]\d{0,8}$/.test(seed),'invalid independent seed base');
 assert.equal(src.split('seedBase=198416').length,2,'seed seam changed');
 src=src.replace('seedBase=198416','seedBase='+seed);
}
const runtime=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
try {
 await writeFile(temp,src,{flag:'wx'});
 const runner=spawn(process.execPath,[fileURLToPath(temp),...process.argv.slice(2)],{stdio:'inherit',env:{...process.env,EQ10_RUNTIME:runtime}});
 const code=await new Promise((resolve,reject)=>{runner.once('close',resolve);runner.once('error',reject);});
 assert.equal(code,0,'native role comparison failed');
}finally{
 await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});
}
