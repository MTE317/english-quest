// Reuse the existing native campaign, pointing its diagnostic imports here.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const p=new URL('.firepower-natural-'+randomUUID()+'.mjs',import.meta.url);
const origin=new URL('../enemy-concepts-step2/natural-run.mjs',import.meta.url);
const source=await readFile(origin,'utf8');
const needle='../enemy-concepts-step2/natural-policy.mjs';
assert.equal(source.split(needle).length,2);
try{
 await writeFile(p,source.replace(needle,'../enemy-firepower/natural-policy.mjs'),{flag:'wx'});
 const proc=spawn(process.execPath,[fileURLToPath(p),...process.argv.slice(2)],{stdio:'inherit'});
 const code=await new Promise((resolve,reject)=>{proc.once('error',reject);proc.once('close',resolve);});
 assert.equal(code,0,'enemy-firepower natural campaign did not complete');
}finally{await unlink(p).catch(e=>{if(e.code!=='ENOENT')throw e;});}
