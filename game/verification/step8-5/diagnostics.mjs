// Diagnostics are independent policies, not changes to the game or the main campaigns.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {validateCases} from '../step8-natural/summarize.mjs';
const work=resolve(process.argv[2]??'.'),out=resolve(process.argv[3]??'.');
const finish=process.argv.includes('--complete');
const readRows=async path=>(await readFile(path,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
const cases=[
  ['step84-final-1-none','STEP8-4 control'],
  ['step85-isolate-default-equip','default weapon selection only'],
  ['step85-isolate-original-recovery','original battle and field decision'],
  ['step85-isolate-combat-original','original battle decision only'],
  ['step85-isolate-field-original','original field decision only'],
];
const results=[];
const sum=(rows,fn)=>rows.reduce((n,x)=>n+fn(x),0);
function summary(rows){
  if(!rows.length)return null;
  return {completed:rows.filter(r=>r.bossDone&&r.endLevel>=r.star*10).length,questions:sum(rows,r=>r.questions),runs:sum(rows,r=>r.runs),wipes:sum(rows,r=>r.wipes),retreats:sum(rows,r=>r.retreats),gold:rows.at(-1).end.gold,shop:sum(rows,r=>-(r.flow.shop?.gold??0)),revive10:sum(rows,r=>r.itemsUsed.revive_salts??0),revive30:sum(rows,r=>r.itemsUsed.hi_revive_salts??0),revive100:sum(rows,r=>r.itemsUsed.life_drop??0),stages:rows.map(r=>({star:r.star,questions:r.questions,runs:r.runs,wipes:r.wipes,retreats:r.retreats,gold:r.end.gold,shop:-(r.flow.shop?.gold??0)}))};
}
const raw={};
for(const [file,label] of cases){
  const rows=validateCases(await readRows(resolve(work,file+'.jsonl')),{accuracy:1,incenseMode:'none'});
  if(finish){assert.equal(rows.length,2);assert.equal(summary(rows).completed,2);}
  raw[file]=rows;results.push({file,label,...summary(rows)});
}
const early=await readRows(resolve(work,'step84-final-1-standard.jsonl'));
const control=await readRows(resolve(work,'step85-1-standard.jsonl'));
const reserve=await readRows(resolve(work,'step85-life-reserve.jsonl'));
const life=[];
for(const [label,rows] of [['hold two at ★3',control.slice(0,1)],['skip purchases below 100,000G',reserve]]){
  validateCases([...early,...rows],{accuracy:1,incenseMode:'standard'});
  if(finish){assert.equal(rows.length,1);assert.equal(summary(rows).completed,1);}
  life.push({label,...summary(rows)});
}
raw['step85-life-control']=control.slice(0,1);raw['step85-life-reserve']=reserve;
const report={noIncense:results,lifePurchase:life,raw};
if(finish){await writeFile(resolve(out,'diagnostics.json.gz'),gzipSync(JSON.stringify(report)));}
console.log(JSON.stringify({noIncense:results,lifePurchase:life},null,2));
