// Instrument the checked-in STEP4 native campaign without editing game logic.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { snapshotHooks } from './snapshot-hooks.mjs';

const [profile='standard',start='1',count='1',limit='300',composition='balanced',policy='main',site] = process.argv.slice(2);
assert(['standard','expert','beginner'].includes(profile));
assert([start,count,limit].every(n=>/^[1-9]\d*$/.test(n)));
assert(['balanced','physical','magic','defense','control'].includes(composition));
assert(['main','diary','multi','optional'].includes(policy));
assert.equal(Boolean(site),policy==='optional');
const source=new URL('../economy-step4/run.mjs',import.meta.url);
const temp=new URL('.step5-snapshot-'+randomUUID()+'.mjs',source);
let body=await readFile(source,'utf8');
const anchor='try {\n  await writeFile(battleTemporary,battleBody';
assert.equal(body.split(anchor).length,2,'STEP4 campaign-compilation seam changed; review before replay');

body=body.replace(anchor,[
 "body=\"import { createSnapshotCollector, compositionSpecs } from '../difficulty-step5/snapshot-catalog.mjs';\\n\"+body;",
 ...snapshotHooks.map(([a,b])=>"edit("+JSON.stringify(a)+","+JSON.stringify(b)+");"),
 anchor
].join('\n'));
try {
 await writeFile(temp,body,{flag:'wx'});
 const args=[fileURLToPath(temp),'A',profile,start,count,limit,policy,...site?[site]:[]];
 const child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,EQ5_COMPOSITION:composition,EQ5_POLICY:policy,EQ5_SEED_START:start}});
 const code=await new Promise((r,j)=>{child.once('error',j);child.once('close',r)});
 assert.equal(code,0,'native STEP5 campaign failed');
} finally { await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;}); }
