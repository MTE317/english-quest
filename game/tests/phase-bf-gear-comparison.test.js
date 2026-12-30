import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {validateGearTeam} from '../verification/phase-bf/gear-comparison.mjs';

const runner=fileURLToPath(new URL('../verification/phase-bf/native-comparison.mjs',import.meta.url));
const comparator=fileURLToPath(new URL('../verification/phase-bf/compare-gear.py',import.meta.url));
const jsonlines=path=>readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);
test('装備比較は実エンジンで育成/魔石固定、装備制約とペア一致を検証する',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'eq-gear-comparison-'));
  try{
    const out=join(tmp,'raw.jsonl'),fixtures=join(tmp,'fixtures.jsonl'),kits=join(tmp,'kits.jsonl'),summary=join(tmp,'summary.csv');
    const env={...process.env,MODE:'gear',DRAWS:'1',ROLE_SCOPE:'primary',ROLE_SITES:'1',ACCURACIES:'.8',OUT:out,FIXTURE_OUTPUT:fixtures,KITS:kits};
    // Explicitly isolate from externally selected resume/frozen-result options.
    for(const k of ['RESUME','FIXTURE_INPUT','FIXTURE_ALLOW_MISSING','FIXTURES_ONLY','PROBE_JOB'])delete env[k];
    const run=()=>execFileSync(process.execPath,[runner,'2'],{env,timeout:120000});
    run();
    const raw=jsonlines(out),fixture=jsonlines(fixtures),kit=jsonlines(kits);
    assert.equal(fixture.length,3);assert.equal(kit.length,3);assert(raw.length>=3&&raw.length%3===0);
    for(const row of raw){
      assert.equal(row.slotTelemetry.length,6);
      const sum=field=>row.slotTelemetry.reduce((n,s)=>n+s[field],0);
      assert(sum('incoming')<=row.incoming&&sum('outgoing')<=row.outgoing);
      for(const [id,n] of Object.entries(row.skillUseCounts)){
        assert.equal(row.slotTelemetry.reduce((s,p)=>s+(p.skillUseCounts[id]??0),0),n);
        assert((row.verifiedSkillUseCounts[id]??0)<=n);
      }
    }
    const standard=fixture.find(x=>x.mode==='standard').game;
    const data=await loadPublicGameData();
    for(const x of fixture)validateGearTeam(data,x.game,2,x.mode,standard);
    const illegal=structuredClone(fixture.find(x=>x.mode==='under').game);
    illegal.party[0].lv++;
    assert.throws(()=>validateGearTeam(data,illegal,2,'under',standard),/training differs/);
    const wrongGear=structuredClone(fixture.find(x=>x.mode==='rich').game);
    wrongGear.party[0].equip.weapon=structuredClone(standard.party[0].equip.weapon);
    assert.throws(()=>validateGearTeam(data,wrongGear,2,'rich',standard),/wrong quality/);
    assert.equal(new Set(raw.map(r=>r.gearComparison.trainingKey)).size,1);
    assert.equal(new Set(raw.map(r=>r.gearComparison.equipmentKey)).size,3);
    const compare=()=>execFileSync('python3',[comparator,'--input',out,'--out',summary]);
    compare();
    const csv=readFileSync(summary,'utf8');
    assert.match(csv,/distinctMemberFixtures,/);assert.match(csv,/,under,0\.8,/);assert.match(csv,/,rich,0\.8,/);
    writeFileSync(out,raw.filter((r,i)=>i!==0).map(r=>JSON.stringify(r)).join('\n')+'\n');
    assert.throws(compare,/Missing or unmatched comparison cells/);
    // Resume normal mode's result map also checks the frozen gear identity.
    writeFileSync(out,raw.map(r=>JSON.stringify(r)).join('\n')+'\n');
    env.RESUME='1';env.FIXTURE_INPUT=fixtures;delete env.FIXTURE_OUTPUT;delete env.KITS;
    run();assert.equal(jsonlines(out).length,raw.length);
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
