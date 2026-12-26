// Compare two branches of the same actual 80% campaign checkpoint.
// An abandoned baseline is not called a clear. The alternate is a real route
// with stronger purchased supplies, and its final town save can be continued.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {validateCases,validateCheckpoint} from './summarize.mjs';
const [sourcePath,baselineCheckpointPath,priorRowsPath,alternativePath]=process.argv.slice(2);
const checkpoint=async p=>{const b=await readFile(p);return JSON.parse(p.endsWith('.gz')?gunzipSync(b):b);};
const rows=async p=>(await readFile(p,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
const source=await checkpoint(sourcePath),abandoned=await checkpoint(baselineCheckpointPath);
const priorRows=await rows(priorRowsPath),alt=await rows(alternativePath);
const stage=source.star,prior=source.row,base=abandoned.row;
assert(prior&&base&&alt.length===1&&alt[0].star===stage);
assert.equal(abandoned.star,stage);assert.equal(base.star,stage);
validateCases(priorRows);validateCheckpoint(priorRows,source);validateCheckpoint(priorRows,abandoned);
validateCases([...priorRows,alt[0]]);
for(const r of [base,alt[0]]){
  assert.equal(r.accuracy,source.config.accuracy);assert.equal(r.incenseMode,source.config.incenseMode);
  assert.deepEqual(r.expHistory.slice(0,prior.runs),prior.expHistory,'common prefix');
}
assert.equal(alt[0].stop,'stage-complete');
const g=JSON.parse(Object.fromEntries(abandoned.gameStorage)['englishQuest.save.v5']).game;
const gold=(r,key)=>r.flow[key]?.gold??0;
const after=(r,k)=>r[k]-prior[k];
const delta=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,(a[k]??0)-(b[k]??0)]).filter(([,n])=>n));
const summary=(r,completed,endGold,endLevel)=>({completed,runs:after(r,'runs'),clears:after(r,'clears'),wipes:after(r,'wipes'),retreats:after(r,'retreats'),questions:after(r,'questions'),wins:after(r,'wins'),battles:after(r,'battles'),shopGold:-(gold(r,'shop')-gold(prior,'shop')),endGold,endLevel,itemsUsed:delta(r.itemsUsed,prior.itemsUsed)});
console.log(JSON.stringify({star:stage,sourceRuns:prior.runs,sourceQuestions:source.totalQuestions,policy:'same checkpoint/seed; change shop budget and preference for high-absolute-heal items; natural paths can diverge; baseline was interrupted, not a clear',baseline:summary(base,false,g.gold,Math.min(...g.party.map(m=>m.lv))),strongerStock:summary(alt[0],true,alt[0].end.gold,alt[0].endLevel)},null,2));
