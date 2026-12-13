import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {aggregate,normalize,wilson,target} from './report.mjs';

const trial=(over={})=>({star:1,stage:'S0',mode:'battle',enemyClass:'normal',
  accuracy:80,diary:false,siteId:'grass-alias',partySeed:1,seed:1,profile:'standard',
  composition:'balanced',enemyIds:['slime','wolf','slime'],outcome:'win',...over});
function site(rows){return aggregate(rows).summary.find(r=>r.scope==='site');}

test('both immutable target tables and extreme interval boundaries',()=>{
  assert.equal(target(3,'S0','normal'),.9);
  assert.equal(target(4,'S0','normal'),.7);
  assert.equal(target(7,'S0','bounty'),.005);
  assert.equal(target(1,'S4','normal'),.999);
  assert.deepEqual(wilson(0,0),[null,null]);
  assert.equal(wilson(0,12)[0],0);
  assert.ok(wilson(12,12)[0]<.9);
  assert.equal(wilson(12,12)[1],1);
});
test('no fake zeros; timeout and impossible coverage are distinct',()=>{
  const a=aggregate([trial(),trial({seed:2,outcome:'timeout'})],{
    coverage:[{star:1,stage:'S0',siteId:'grass-alias',n:2},{star:1,stage:'S4',siteId:'grass-alias'}],
  });
  const s=a.summary.find(r=>r.scope==='site');
  assert.equal(s.n,1); assert.equal(s.omitted,1); assert.equal(s.rate,1);
  assert.equal(s.questionsObserved,0); assert.equal(s.questionsMean,null);
  assert.deepEqual(a.coverage.map(x=>x.status),['partial','not_measured']);
  assert.equal(s.evidence,'incomplete');
  const sidecar=aggregate([trial()],{coverage:[{star:1,stage:'S0',siteId:'grass-alias',mode:'battle',enemyClass:'boss',partySeed:1}]});
  assert.equal(sidecar.coverage[0].status,'not_measured');
});
test('repeated battle seeds require new party or independent trial coordinates',()=>{
  assert.throws(()=>aggregate([trial(),trial()]),/duplicate trial/);
  assert.doesNotThrow(()=>aggregate([trial(),trial({partySeed:2})]));
  assert.equal(normalize(trial()).enemyIds,'slime|slime|wolf');
  assert.equal(normalize(trial({accuracy:1})).accuracy,100);
  assert.equal(normalize(trial({accuracy:.6})).accuracy,60);
  assert.throws(()=>normalize(trial({star:8})),/invalid trial/);
  assert.throws(()=>normalize(trial({partySeed:null})),/party identity/);
});
test('directional flags need sufficient parties, intervals, and total observations',()=>{
  const under=Array.from({length:24},(_,i)=>trial({seed:i,partySeed:i%3,outcome:'loss'}));
  assert.ok(!site(under).flags.includes('too_strong'));
  assert.ok(site(under).flags.includes('large_gap_unconfirmed'));
  const n=Array.from({length:219},(_,i)=>trial({seed:i,partySeed:i%3,outcome:'loss'}));
  assert.ok(site(n).flags.includes('too_strong'));
  const oneTrajectory=n.map(r=>({...r,partyId:'snapshot-'+r.partySeed,partySeed:123}));
  assert.equal(site(oneTrajectory).partyStateCount,3);
  assert.equal(site(oneTrajectory).partySourceCount,1);
  assert.ok(!site(oneTrajectory).flags.includes('too_strong'));
  const weak=Array.from({length:240},(_,i)=>trial({seed:i,partySeed:i%3,enemyClass:'boss'}));
  assert.ok(site(weak).flags.includes('too_weak'));
  const rare=Array.from({length:300},(_,i)=>trial({seed:i,partySeed:i%3,stage:'S4'}));
  assert.equal(site(rare).screeningTrialCount,5000);
  assert.equal(site(rare).evidence,'provisional');
});
test('opening round threshold uses percent and measured denominator',()=>{
  const hits=Array.from({length:30},(_,i)=>trial({seed:i,initialDamagePct:i<9?40:.1}));
  assert.equal(site(hits).initialDamageHighRate,.3);
  assert.equal(normalize(trial({initialDamagePct:.6})).metrics.initialDamagePct,.006);
  assert.ok(site(hits).flags.includes('first_round_damage_probe'));
});
test('expedition rates use different denominators and distinguish exit types',()=>{
  const e=x=>trial({mode:'expedition',enemyClass:undefined,...x});
  const s=site([
    e({seed:1,outcome:'clear',bossReached:true,bossWon:true,hpSpent:70,itemsUsed:{potion:2},alchemyUsed:0}),
    e({seed:2,outcome:'wipe',bossReached:true,bossWon:false,knockouts:6}),
    e({seed:3,outcome:'return',bossReached:false,bossWon:false}),
    e({seed:4,outcome:'return'}),
  ]);
  assert.equal(s.rate,1/4); assert.equal(s.bossReachRate,2/3); assert.equal(s.bossWinGivenReach,1/2);
  assert.equal(s.returnRate,.5); assert.equal(s.wipeRate,.25); assert.equal(s.itemsUsedMean,2);
  assert.equal(s.alchemyUsedObserved,1); assert.equal(s.alchemyUsedMean,0); assert.equal(s.expected,null);
  assert.throws(()=>normalize(e({bossReached:false,bossWon:true})),/boss win without reach/);
  const noBoss=site([e({bossPresent:false,bossReached:false,bossWon:false,midbossPresent:true,midbossReached:true,midbossWon:false})]);
  assert.equal(noBoss.bossReachRate,null); assert.equal(noBoss.midbossReachRate,1); assert.equal(noBoss.midbossWinGivenReach,0);
});
test('composition differences compare matched conditions, not mixed accuracy or diaries',()=>{
  const sets=Array.from({length:45},(_,i)=>[
    trial({seed:i,partySeed:i%3,outcome:'loss',composition:'physical'}),
    trial({seed:i,partySeed:i%3,composition:'magical'}),
    trial({seed:i,partySeed:i%3,composition:'defense',accuracy:60}),
    trial({seed:i,partySeed:i%3,composition:'status',diary:true}),
  ]).flat();
  const a=aggregate(sets);
  assert.equal(a.contrasts.length,1);
  assert.equal(a.contrasts[0].flag,'composition_gap');
  assert.deepEqual([a.contrasts[0].weakComposition,a.contrasts[0].strongComposition],['physical','magical']);
  assert.equal(a.contrasts[0].deltaPp,100);
});
test('CLI writes all CSV output from a JSONL artifact',()=>{
  const d=mkdtempSync(join(tmpdir(),'step5-report-'));
  try {
    const input=join(d,'runs.ndjson'), out=join(d,'report');
    writeFileSync(input,[trial(),trial({seed:2,accuracy:60})].map(x=>JSON.stringify(x)).join('\n'));
    const stdout=execFileSync(process.execPath,[fileURLToPath(new URL('./report.mjs',import.meta.url)),input,'--out',out],{encoding:'utf8'});
    assert.equal(JSON.parse(stdout).trials,2);
    for(const f of ['battles','expeditions','priority','compositions','coverage']) assert.ok(readFileSync(join(out,f+'.csv'),'utf8').length);
  }finally{rmSync(d,{recursive:true,force:true});}
});
