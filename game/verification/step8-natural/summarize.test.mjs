import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {CASES,validateCases,stageSummary,renderReport,validateBoundary,validateCheckpoint} from './summarize.mjs';
const read=async key=>(await readFile(new URL(`./results/${key}.jsonl`,import.meta.url),'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
test('natural campaign report validates cross-star carry and actual battle/learning/resource ledgers',async()=>{
  const cases=[];
  for(const [key,label] of CASES){const rows=await read(key);validateCases(rows);const summary=rows.map(r=>stageSummary(r,key));assert.equal(summary.length,rows.length);for(const [i,s] of summary.entries()){assert.equal(s.netGold,rows[i].end.gold-rows[i].start.gold);assert(s.fieldWinPct>=0&&s.fieldWinPct<=100);assert(s.weaponSameStar+s.weaponBelowStar<=6);assert.equal(s.questions,rows[i].questions);}cases.push({key,label,rows,summary});}
  const report=renderReport(cases,'fixture');assert.match(report,/全体集計/);assert.match(report,/100% お香なし/);
});
test('natural campaign report refuses corrupt ledger and gaps, does not fabricate missing stars',async()=>{
  const rows=await read('adaptive-1');assert(rows.length>=2);
  const bad=structuredClone(rows);bad[1].end.gold++;assert.throws(()=>validateCases(bad),/ledger gold/);
  assert.throws(()=>validateCases(rows.slice(1)),/consecutive stars/);
  validateCases(rows.slice(0,1));const r=stageSummary(rows[0],'one');assert.equal(r.star,1);
});

test('saved town checkpoints and observed phase boundaries agree with actual logs',async()=>{
  let boundaries=null;
  try{boundaries=JSON.parse(await readFile(new URL('./results/phase-boundaries.json',import.meta.url),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  for(const [key] of CASES){
    const rows=await read(key);
    const cp=JSON.parse(gunzipSync(await readFile(new URL(`./checkpoints/${key}.json.gz`,import.meta.url))));
    const completed=validateCheckpoint(rows,cp);
    assert.equal(completed,rows.at(-1).star===12&&rows.at(-1).stop==='stage-complete');
    for(const row of rows){const b=boundaries?.[key.replace('adaptive-','')]?.[String(row.star)];if(b)validateBoundary(row,b);}
  }
});
