import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { harvest } from './summarize-mp-route-grid.mjs';

test('matched route grid distinguishes missing result, cutoff, and actual boss clear',()=>{
  const dir=mkdtempSync(join(tmpdir(),'eq-stage7-route-grid-'));
  const make=(s,r,i)=> {
    const g=s==='0'&&i===1;
    const run={battles:60,trips:9,asked:550,wins:g?59:58,wipes:g?1:2,retreats:0,
      final:{ap:[19],gold:350},milestones:{1:{node:'map1_well',battle:9},...(g?{2:{node:'map2_stoneguard_pass',battle:45}}:{})},
      stage7:{mode:'three',availability:{},purchases:[
        {member:0,kind:'learn',id:'warrior_U01',cost:60,battle:16},
        {member:0,kind:'visit',id:'knight',cost:500,battle:29},
        {member:1,kind:'upgrade',id:'knight_A01',cost:10,battle:17},
      ],casts:[]}};
    writeFileSync(join(dir,`case-${s}-${r}-${i}.json`),JSON.stringify({limit:60,seedStart:i,perCase:1,
      results:{[r===80?'finalAffinityMain':'finalAffinityMain'+r]:{rate:r/100,hours:0,runs:[run]}}}));
  };
  try {
    for(const s of ['0','.5','1'])for(const r of [65,80,95])for(const i of [1,2,3])make(s,r,i);
    const result=harvest(dir);
    assert.equal(result.cases.length,27);
    const [zero,half]=result.aggregate;
    assert.equal(zero.gramClears,9);
    assert.equal(zero.grondelClears,3);
    assert.equal(zero.grondelFirstMedianAmongClears,45);
    assert.equal(half.grondelFirstMedianAmongClears,null);
    assert.equal(zero.meanLeadApSpent,60);
    assert.equal(zero.meanLeadJobFee,500);
    assert.equal(result.cases[0].apSpentTeam,70);
    assert.equal(result.cases[0].firstCast.warrior_U01,null);
    assert(result.cases.find(x=>x.scale===1&&x.rate===95&&x.seed===3).grondel===null);
    rmSync(join(dir,'case-1-95-3.json'));
    assert.throws(()=>harvest(dir),/missing 1:95:3/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
