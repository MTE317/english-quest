import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, parseFile, percentile } from './natural-report.mjs';
const zero={arrival:{},gearUpdates:[],clears:[],supplies:[],consumption:[],composition:'balanced'};
const refs={before:'1'.repeat(40),after:'2'.repeat(40)};
const f={trip:1,star:7,result:'win',role:'boss',finalBoss:true,questions:2,rounds:1,lowerStarRevisit:false,
 before:[[10,10,10,10]],after:[[6,4,10,10]]};
const raw=(arm,fights)=>({commit:refs[arm],limit:300,seedStart:1,perCase:1,economyStep4:{policy:'main'},results:{standard:{
 profile:'standard',rate:.8,runs:[{seedIndex:1,campaignSeed:2654435761,battles:fights.length,asked:fights.length*2,
  wipes:fights.some(x=>x.result==='lose')?1:0,trips:1,censor:'battle horizon',route:[{trip:1,result:'return'}],
  naturalAcceptance:{...zero,fights,arrival:fights.length?{7:{battle:1,levels:[17],cumulativeQuestions:0}}:{}}}]} }});
const one=(arm,fs)=>parseFile(arm+'-standard-80-0-balanced-1.json',raw(arm,fs),refs);
test('paired changes count final completion gains, not censored rows as fights',()=>{
 const t=compare([...one('before',[]),...one('after',[f])]);
 assert.equal(t.cohorts[0].gainedFinalKills,1);
 assert.equal(t.cohorts[0].qaDeltaP50,2);
 const before=t.stars.find(r=>r.star===7&&r.arm==='before');
 const after=t.stars.find(r=>r.star===7&&r.arm==='after');
 assert.equal(before.unobserved,1);
 assert.equal(before.arrivalLevelP50,null);
 assert.equal(after.postStarHpP50,.6);
 assert.equal(after.netMpLossP50,.6);
 assert.equal(t.classes.find(r=>r.star===7&&r.arm==='after'&&r.role==='boss').winRate,1);
});
test('a SHA or missing paired seed cannot be reported as an equivalent cohort',()=>{
 assert.throws(()=>compare(one('before',[f])),/unpaired/);
 assert.throws(()=>parseFile('before-standard-80-0-balanced-1.json',raw('after',[f]),refs),/wrong native SHA/);
});
test('P90 is interpolated over observed battles and retains empty groups as null',()=>{
 assert.equal(percentile([null,NaN],.9),null);
 assert(Math.abs(percentile([1,2,3,10],.9)-7.9)<1e-10);
 const t=compare([...one('before',[]),...one('after',[f])]);
 assert.equal(t.cohorts[0].questionsBeforeP90,0);
 assert.equal(t.cohorts[0].questionsAfterP90,2);
 assert.equal(t.cohorts[0].qaDeltaP90,2);
 const boss=t.classes.find(r=>r.star===7&&r.arm==='after'&&r.role==='boss');
 assert.equal(boss.questionsP90,2);
 assert.equal(boss.roundsP90,1);
 assert.equal(t.classes.find(r=>r.star===7&&r.arm==='before'&&r.role==='boss').questionsP90,null);
});
