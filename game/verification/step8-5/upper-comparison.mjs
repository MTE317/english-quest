// Compare legitimate late-game policies from exactly the same completed ★10 checkpoint.
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {validateCases} from '../step8-natural/summarize.mjs';
const work=resolve(process.argv[2]??'.'),output=resolve(process.argv[3]??'.');
const readRows=async name=>(await readFile(resolve(work,name+'.jsonl'),'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
const sum=(xs,fn)=>xs.reduce((n,x)=>n+fn(x),0);
const result=[];
for(const id of ['.9-standard','.8-standard']){
  const src=JSON.parse(await readFile(resolve(work,'step85-boundaries',id,'star10.state'),'utf8'));
  const cid=JSON.parse(await readFile(resolve(work,'step85-boundaries-upper',id,'star10.state'),'utf8'));
  assert.deepEqual(src,cid);assert.equal(src.star,11);assert.equal(src.row,null);
  const early=await readRows('step84-final-'+id);
  const main=await readRows('step85-'+id);
  const upper=await readRows('step85-upper-'+id);
  const common=[...early,...main.filter(r=>r.star<=10)],later=main.filter(r=>r.star>=11);
  assert.equal(common.length,10);
  const config={accuracy:src.config.accuracy,incenseMode:'standard'};
  validateCases([...common,...upper],config);validateCases([...common,...later],config);
  const totals=rows=>({observed:rows.length,completed:rows.filter(r=>r.bossDone&&r.endLevel>=r.star*10).length,questions:sum(rows,r=>r.questions),wipes:sum(rows,r=>r.wipes),retreats:sum(rows,r=>r.retreats),runs:sum(rows,r=>r.runs),shop:sum(rows,r=>-(r.flow.shop?.gold??0)),endGold:rows.at(-1)?.end.gold??null,stages:rows.map(r=>({star:r.star,stop:r.stop,level:r.endLevel,bossDone:r.bossDone,questions:r.questions,runs:r.runs,wipes:r.wipes,retreats:r.retreats,shop:-(r.flow.shop?.gold??0),gold:r.end.gold}))});
  result.push({id,source:{star:src.star,totalQuestions:src.totalQuestions,totalCorrect:src.totalCorrect,gold:JSON.parse(Object.fromEntries(src.gameStorage)['englishQuest.save.v5']).game.gold},main:totals(later),upper:totals(upper),raw:{main:later,upper}});
}
await writeFile(resolve(output,'upper-comparison.json.gz'),gzipSync(JSON.stringify(result)));
console.log(JSON.stringify(result.map(({raw,...r})=>r),null,2));
