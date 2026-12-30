import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {defaultPartySpecs} from '../js/game-state.js';
import {partyModes,partyRoster,validatePartyFixture} from '../verification/phase-bf/party-comparison.mjs';

const runner=fileURLToPath(new URL('../verification/phase-bf/native-comparison.mjs',import.meta.url));
const comparator=fileURLToPath(new URL('../verification/phase-bf/compare-parties.py',import.meta.url));
const lines=path=>readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);

test('5種の実際に異なる6人編成を合法育成・装備で同一シード計測する',async()=>{
  const data=await loadPublicGameData(),defaults=defaultPartySpecs(data),tmp=mkdtempSync(join(tmpdir(),'eq-party-comparison-'));
  try{
    const out=join(tmp,'raw.jsonl'),fixtures=join(tmp,'fixtures.jsonl'),summary=join(tmp,'summary.csv');
    const env={...process.env,MODE:'parties',DRAWS:'1',ROLE_SCOPE:'primary',ROLE_SITES:'1',ACCURACIES:'.8',OUT:out,FIXTURE_OUTPUT:fixtures};
    for(const k of ['RESUME','FIXTURE_INPUT','FIXTURE_ALLOW_MISSING','FIXTURES_ONLY','PARTY_JOBS','PROBE_JOB','KITS'])delete env[k];
    execFileSync(process.execPath,[runner,'2'],{env,timeout:120000});
    const raw=lines(out),teams=lines(fixtures);
    assert.deepEqual(teams.map(t=>t.mode),partyModes);
    assert.equal(new Set(teams.map(t=>t.game.party.map(m=>m.job).join('/'))).size,5);
    assert(raw.length>=5&&raw.length%5===0);
    for(const {mode,star,game} of teams){
      const roster=partyRoster(data,defaults,mode);
      validatePartyFixture(data,game,star,roster);
      assert.deepEqual(game.party.map(m=>m.job),roster);
    }
    const fixture=structuredClone(teams.find(x=>x.mode==='physical'));
    fixture.game.party[0].lv++;
    assert.throws(()=>validatePartyFixture(data,fixture.game,2,partyRoster(data,defaults,'physical')));
    const custom=['monk','knight','thief','white_mage','bard','black_mage'];
    assert.deepEqual(partyRoster(data,defaults,'custom',custom),custom);
    assert.throws(()=>partyRoster(data,defaults,'custom',['warrior']),/six explicit job IDs/);
    assert.throws(()=>partyRoster(data,defaults,'custom',[...custom.slice(0,5),'made_up']),/Not a playable job/);
    for(const row of raw){
      assert.deepEqual(row.slotTelemetry.map(s=>s.job),row.partyComparison.jobs);
      assert.equal(row.partyComparison.lv,15);
      assert.equal(row.partyComparison.apAllocated,500);
    }
    execFileSync('python3',[comparator,'--input',out,'--out',summary]);
    const csv=readFileSync(summary,'utf8');
    for(const mode of partyModes.slice(1))assert(csv.includes(','+mode+',0.8,'));
  }finally{rmSync(tmp,{recursive:true,force:true});}
});
