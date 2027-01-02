import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
// A small seeded model smoke in CI. Full 2,000-per-item and supplied
// expedition runs are saved separately; this does not estimate balance.
test('STEP10 model links every recipe and all fixed-source material definitions',()=>{
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'eq-craft-step10-pace-'));
 try{
  execFileSync(process.execPath,[fileURLToPath(new URL('../verification/crafting-step10-pace/run.mjs',import.meta.url)),'--boss-trials','8','--out',scratch],{timeout:180000,maxBuffer:1024*1024});
  const summary=JSON.parse(fs.readFileSync(path.join(scratch,'summary.json')));
  assert.equal(summary.auditSummary.equipmentOptions,3647);
  assert.equal(summary.auditSummary.magicOptions,738);
  assert.equal(summary.auditSummary.advanceRoutes,194);
  assert.equal(summary.auditSummary.sourceTopology.unavailableIngredients,0);
  assert.equal(summary.auditSummary.sourceTopology.wrongStarIngredients,0);
  const boss=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(scratch,'boss-targeted.json.gz'))));
  assert.equal(boss.rows.length,42);
  for(const row of boss.rows){assert.equal(row.base.trials,8);assert.equal(row.base.censored,0);assert.equal(row.draws.base.length,8);}
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
});
