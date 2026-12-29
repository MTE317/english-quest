import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,validateCell,renderReport,BASE,RUNNER,weaponPenaltyShare,requiredGearLevel,RULES} from '../verification/step3-diagnostics/analyze.mjs';

// Synthetic structure only; never reported as a measured campaign.
function cell({seed='long-a',profile='standard',accuracy=.9,wins=4,battles=10,clears=1,drawn=12,retained=2,goldDelta=-4000}={}){
 const trips=5,losses=trips-clears;
 const star={trips,clears,losses,retreats:0,scouts:0,wipes:losses,battles,wins,questions:battles*10,correct:battles*9,blockedActions:0,awardedAp:100,awardedXp:1000,goldDelta,lootGold:1000,spentEffects:300,drawnGear:drawn,retainedGear:retained,roles:{normal:{battles,wins,questions:battles*10,correct:battles*9,knockouts:2,blockedActions:0}},town:{shop:300},materials:{some:-1},materialLoot:{some:1},materialSpend:{some:2},itemUse:{potion:2},firstAttempt:{gold:10000,weaponStars:[1,1,1,1,1,1]},firstClear:clears?{trip:1,questions:20}:null,lastParty:{gold:6000,ap:10}};
 return {baselineSHA:BASE,seed,profile,accuracy,effects:'standard',exitCode:0,status:'trip_limit',complete:false,trip:trips,reachedClearedStar:clears?1:0,highestAttemptedStar:1,finalBossStar:0,runnerConfig:{runnerSHA:RUNNER,accuracy,seedTag:seed,profile,effectMode:'standard',maxQuestionsPerBattle:400},totals:{battles,wins,questions:battles*10,correct:battles*9,clears,wipes:losses,defeats:losses,retreats:0,blockedActions:0},stars:{1:star},consistent:true,invalidTraceLines:0,watchdog:false};
}

test('STEP3 retains all expected cells including absent cells; a cap is not a clear',()=>{
 const q=analyze({cells:[cell()]});
 assert.equal(q.expected,32);assert.equal(q.received,1);assert.equal(q.valid,1);assert.equal(q.missing.length,31);assert.equal(q.readyForReview,false);
 const c=q.cohorts.find(c=>c.profile==='standard'&&c.accuracy===.9);
 assert.equal(c.map20Clears,0);assert.equal(c.censored,1);assert.equal(c.clearQuestions.n,0);
 const late=q.stars.find(c=>c.profile==='standard'&&c.accuracy===.9&&c.star===12);
 assert.equal(late.attempted,0);assert.equal(late.metrics.normalWinRate.median,null);
 assert.match(renderReport(q),/Incomplete evidence/);
});
test('STEP3 excludes watchdog/blocked/error/mismatched-engine observations',()=>{
 for(const transform of [
  r=>{r.status='watchdog';r.exitCode=2;r.watchdog=true;},
  r=>{r.totals.blockedActions=1;},
  r=>{r.baselineSHA='different';},
  r=>{r.runnerConfig.runnerSHA='different';},
  r=>{r.stars[1].roles.normal.wins++;}
 ]){
  const r=cell();transform(r);
  assert(validateCell(r).length>0);
  const q=analyze({cells:[r]});assert.equal(q.valid,0);assert.equal(q.invalid.length,1);assert.equal(q.flags.length,0);
 }
});
test('STEP3 rejects duplicate and unexpected cell identity',()=>{
 assert.throws(()=>analyze({cells:[cell(),cell()]}),/duplicate cell/);
 assert.throws(()=>analyze({cells:[cell({seed:'fake-seed'})]}),/unexpected cell/);
});
test('STEP3 seed-weighted medians do not pool repeated fights; replicated screens stay descriptive',()=>{
 const result=analyze({cells:[cell({wins:4,battles:10}),cell({seed:'long-b',wins:20,battles:100})]});
 const s=result.stars.find(x=>x.profile==='standard'&&x.accuracy===.9&&x.star===1);
 assert.equal(s.metrics.normalWinRate.n,2);assert(Math.abs(s.metrics.normalWinRate.median-.3)<1e-9);
 assert.equal(s.metrics.retention.median,2/12);
 assert(result.flags.some(f=>f.rule==='normal_pressure'&&f.evidence==='replicated-screen'&&f.seeds.length===2));
 assert(result.flags.some(f=>f.rule==='loss_of_loot'));
});
test('STEP3 zero gear denominator is unknown and observed return is separate from losses',()=>{
 const r=cell({drawn:0,retained:0});const s=r.stars[1];
 s.losses--;s.wipes--;s.retreats++;
 r.totals.wipes--;r.totals.defeats--;r.totals.retreats++;
 const report=analyze({cells:[r]});
 assert.equal(report.valid,1);
 const obs=report.stars.find(x=>x.profile==='standard'&&x.accuracy===.9&&x.star===1).observations[0];
 assert.equal(obs.retention,null);assert.equal(obs.returnRate,.2);assert.equal(obs.wipeRate,.6);
});
test('STEP3 paired caps do not produce a clear-question delta',()=>{
 const a=cell(),b=cell({profile:'advanced',wins:9});
 b.status='wall_time_limit';b.exitCode=124;
 const q=analyze({cells:[a,b]});assert.equal(q.valid,2);
 assert.equal(q.pairs.length,1);assert.equal(q.pairs[0].clearQuestionDelta,null);assert.equal(q.pairs[0].matchedStars.length,1);
});

test('STEP3 derives AP and weapon updates from matching raw trips only',async()=>{
 const {deriveRaw}=await import('../verification/step3-diagnostics/analyze.mjs');
 const r=cell();r.trip=1;r.totals.battles=2;r.totals.questions=20;
 const raw={type:'trip',trip:1,baselineSHA:BASE,runnerSHA:RUNNER,profile:r.profile,seedTag:r.seed,accuracy:r.accuracy,star:1,battles:2,q:20,startAp:120,awardedAp:60,earnedParty:Array.from({length:6},()=>({ap:20})),startWeaponStars:[1,1,1,1,1,1],weapon:[{star:2},...Array.from({length:5},()=>({star:1}))],site:'example',outcome:'clear',discovered:2,regions:1,reached:1,goldDelta:100};
 const d=deriveRaw(r,[raw]);assert.equal(d.available,true);assert.equal(d.byStar[1].impliedApSpend,60);assert.equal(d.byStar[1].weaponStarUpgrades,1);
 assert.equal(deriveRaw(r,[{...raw,seedTag:'different'}]).available,false);
 assert.equal(deriveRaw(r,[{...raw,earnedParty:Array.from({length:6},()=>({ap:40}))}]).byStar[1].negativeApReconciliation,1);
});

test('STEP3 distinguishes intentional one-star progression from actual 2+ weapon penalty',()=>{
 assert.equal(requiredGearLevel(1),1);assert.equal(requiredGearLevel(4),30);assert.equal(requiredGearLevel(10),90);
 assert.equal(weaponPenaltyShare(4,[3,3,3,3,3,3]),0);
 assert.equal(weaponPenaltyShare(4,[2,2,2,3,3,3]),.5);
 assert.equal(weaponPenaltyShare(4,[2,3]),null);
 assert.equal(RULES.weapon_gap({trips:8,entryWeaponCoverage:0,entryWeaponPenaltyShare:0}),false);
 assert.equal(RULES.weapon_gap({trips:8,entryWeaponPenaltyShare:.5}),true);
 assert.equal(RULES.weapon_gap({trips:8,entryWeaponPenaltyShare:null}),false);
});
test('STEP3 splits raw pre-unlock vs eligible visits without crediting the split as causal',async()=>{
 const {deriveRaw}=await import('../verification/step3-diagnostics/analyze.mjs');
 const r=cell();r.trip=2;r.totals.battles=2;r.totals.questions=20;
 const row=(trip,lv,weapon,outcome)=>({type:'trip',trip,baselineSHA:BASE,runnerSHA:RUNNER,profile:r.profile,seedTag:r.seed,accuracy:r.accuracy,star:4,battles:1,q:10,startLvs:Array(6).fill(lv),weapon:Array.from({length:6},()=>({star:weapon})),site:'example',outcome,wiped:outcome==='loss',diagnostics:[{role:'boss',outcome:outcome==='loss'?'loss':'win'}],discovered:2,regions:1,reached:3,goldDelta:100});
 const x=deriveRaw(r,[row(1,26,2,'loss'),row(2,30,3,'clear')]);assert.equal(x.available,true);
 assert.deepEqual(x.byStar[4].belowGearLevel,{trips:1,wipes:1,bossBattles:1,bossWins:0});
 assert.deepEqual(x.byStar[4].atGearLevel,{trips:1,wipes:0,bossBattles:1,bossWins:1});
 assert.equal(x.byStar[4].weaponPenaltyObserved,2);assert.equal(x.byStar[4].weaponPenaltyTrips,1);
});
