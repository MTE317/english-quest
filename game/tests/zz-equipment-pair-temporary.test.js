// Temporary verification transport; remove after recording the paired outputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const verifier=fileURLToPath(new URL('../verification/difficulty-design/campaign-play.mjs',import.meta.url));
const summarize=fileURLToPath(new URL('../verification/equipment-natural-comparison/summarize.mjs',import.meta.url));
test('Temporary paired 80% equipment replay after recommendation repair (2 seeds, 140 fights)',()=>{
 const dir=mkdtempSync(join(tmpdir(),'eq-compare-'));
 try {
  for(const seed of [1,2]) {
   const outputs=[];
   for(const arm of ['refresh']) {
    const c=spawnSync(process.execPath,['--max-old-space-size=512',verifier,'--public-audit','--public-branches',
      '--trace-entry','--trace-sites=map5_sealed_corridor,map5_sector_zero','--case=public80',
      '--battles=140','--samples=1','--seed-start='+seed,'--equipment-audit='+arm,'--progress'],
     {encoding:'utf8',stdio:['ignore','pipe','inherit'],maxBuffer:8*1024*1024});
    assert.equal(c.status,0, String(c.error??c.signal??arm));
    const path=join(dir,arm+'-'+seed+'.json');
    writeFileSync(path,c.stdout);
    outputs.push(path);
   }
   const c=spawnSync(process.execPath,[summarize,...outputs],{encoding:'utf8',maxBuffer:8*1024*1024});
   assert.equal(c.status,0,c.stderr);
   const payload=gzipSync(c.stdout).toString('base64');
   const chunks=payload.match(/.{1,1000}/g);
   for(const [i,piece] of chunks.entries()) console.log('EQ_FIXED_'+seed+'_'+i+'_'+chunks.length+' '+piece);
  }
 } finally { rmSync(dir,{recursive:true,force:true}); }
});
