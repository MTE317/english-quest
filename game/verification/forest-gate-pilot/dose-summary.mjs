import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';

// Reuse only the matched cohorts from #492, whose main was simulation-only.
const published=readFileSync(new URL('campaign.csv',import.meta.url),'utf8').trim().split('\n');
const rows=published.slice(1).map(line=>line.split(',').map(s=>s.replace(/^"|"$/g,'')))
 .filter(r=>['supplyOnly','bulkSingleXpStar2Plus50'].includes(r[0]))
 .map(r=>({mode:r[0], seed:+r[1], fights:+r[2], questions:+r[3], lv:+r[4], wipes:+r[5],
   firstBulkLv:+r[9].split('/')[0], gateClear:+r[10], gateWinBattle:null,questionsToGate:null}));
for (const path of process.argv.slice(2).filter(x=>x!=='--write')){
 const record=JSON.parse(readFileSync(path,'utf8'));
 assert.equal(record.limit,90);
 for(const [mode,{runs}] of Object.entries(record.results))for(const [i,r] of runs.entries()){
  const mid=r.gateBattles.find(b=>b.foes.includes('map2_gate_bulk'));
  rows.push({mode,seed:(record.seedStart??1)+i,fights:r.battles,questions:r.final.questions,lv:r.final.level,wipes:r.wipes,
   firstBulkLv:mid?.partyLevels?.[0]??null,gateClear:Number(Boolean(r.milestones[3])),gateWinBattle:r.milestones[3]?.battle??null,questionsToGate:r.milestones[3]?.beforeTown?.questions??null});
 }
}
const groups=Object.groupBy(rows,r=>r.mode);
const mean=(rs,key)=>Number((rs.reduce((sum,r)=>sum+r[key],0)/rs.length).toFixed(1));
for(const [mode,rs] of Object.entries(groups)){
 assert.deepEqual(rs.map(r=>r.seed).sort((a,b)=>a-b),[1,2,3,4,5,6],mode);
 console.log(JSON.stringify({mode,n:rs.length,clears:rs.reduce((x,r)=>x+r.gateClear,0),questions:mean(rs,'questions'),wipes:mean(rs,'wipes'),lv:mean(rs,'lv'),firstBulk:rs.map(r=>r.firstBulkLv)}));
}
if(process.argv.includes('--write')){
 const keys=Object.keys(rows[0]);
 writeFileSync(new URL('dose-results.csv',import.meta.url),keys.join(',')+'\n'+rows.map(r=>keys.map(k=>r[k]??'').join(',')).join('\n')+'\n');
}
