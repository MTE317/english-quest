// Produce descriptive (not spawn-weighted) statistics for named coverage arms.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const rows=process.argv.slice(2).flatMap(p=>readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse));
assert(rows.length);const seen=new Set();
for(const r of rows){
 assert(r.coverage&&r.carry?.total===19&&r.fixtureOptions.carryProfile==='standard','different carry arm');
 const id=JSON.stringify([r.star,r.site,r.floor,r.seed,r.accuracy,r.fixtureOptions.quality,r.fixtureOptions.levelOffset??-5,r.coverage]);
 assert(!seen.has(id),'duplicate '+id);seen.add(id);
 assert.equal(r.carry.total-r.carry.remainingTotal,r.itemsUsed);
}
const mean=(rs,fn)=>rs.length?+(rs.reduce((s,r)=>s+fn(r),0)/rs.length).toFixed(2):null;
const groups=new Map();
for(const r of rows){const k=JSON.stringify([r.coverage,r.star,r.fixtureOptions.levelOffset??-5,r.fixtureOptions.quality,r.accuracy,r.role]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
for(const [k,rs] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
 const [scope,star,levelOffset,quality,accuracy,role]=JSON.parse(k);const win=rs.filter(r=>r.outcome==='win');
 console.log(JSON.stringify({scope,star,level:star*10+levelOffset,quality,accuracy,role,trials:rs.length,wins:win.length,losses:rs.filter(r=>r.outcome==='loss').length,timeouts:rs.filter(r=>r.outcome==='timeout').length,questions:rs.reduce((n,r)=>n+r.questions,0),correct:rs.reduce((n,r)=>n+r.correct,0),meanQuestions:mean(rs,r=>r.questions),meanWinQuestions:mean(win,r=>r.questions),meanItems:mean(rs,r=>r.itemsUsed),meanWinItems:mean(win,r=>r.itemsUsed),meanWinMpRemainingPct:mean(win,r=>r.mpRemainingPct),exhausted:Object.fromEntries(['hp','mp','cure','revive','other'].map(c=>[c,rs.filter(r=>r.carry.exhausted.includes(c)).length])),knockouts:rs.reduce((n,r)=>n+r.knockouts,0),blocked:rs.reduce((n,r)=>n+r.blocked,0),...(scope==='rare'?{rareDefeats:rs.flatMap(r=>r.rareResult??[]).filter(r=>r.defeated).length,rareEscapes:rs.flatMap(r=>r.rareResult??[]).filter(r=>r.fled).length}:{})}));
}
