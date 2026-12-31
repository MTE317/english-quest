import test from 'node:test';
import assert from 'node:assert/strict';
import {PROFILE_NAMES,ACCURACIES,getPolicy,retryPenalty,retreatReason,canBuyFeather,shouldPrioritizeDiscovery,xpBlockedFrontier,xpBlockedRiskPool,choiceAllowed} from '../verification/step2-simulation/policy.mjs';

test('STEP2 defines four distinct frozen policies and four independent answer rates',()=>{
 assert.deepEqual(PROFILE_NAMES,['beginner','standard','advanced','completionist']);
 assert.deepEqual(ACCURACIES,[1,.9,.8,.7]);
 assert.throws(()=>getPolicy('expert'),/Unknown profile/);
 assert.throws(()=>getPolicy('toString'),/Unknown profile/);
 const policies=PROFILE_NAMES.map(getPolicy);
 assert.equal(new Set(policies.map(JSON.stringify)).size,4);
 for(const p of policies) {
  assert(Object.isFrozen(p));
  assert(p.slots>=0&&p.slots<=3);
  assert(p.effectBudget<=.18);
 }
 assert(getPolicy('completionist').side>getPolicy('advanced').side);
 assert(getPolicy('advanced').enhanceLate>getPolicy('beginner').enhanceLate);
});
test('STEP2 failure history expires rather than permanently blocking prior failed routes',()=>{
 for(const name of PROFILE_NAMES){
  const p=getPolicy(name);
  assert.equal(retryPenalty(100,7,7,p),210);
  assert.equal(retryPenalty(2,7,7+p.retryDecay,p),35);
  assert.equal(retryPenalty(2,7,7+p.retryDecay*2,p),0);
  assert.equal(retryPenalty(0,7,7,p),0);
 }
});
test('STEP2 discovery policy prioritizes lawful frontier after stall (not a free unlock)',()=>{
 for(const name of PROFILE_NAMES){
  const p=getPolicy(name);
  const state={trip:10,lastProgress:10,level:30,maxLevel:120,unseenMain:true};
  assert.equal(shouldPrioritizeDiscovery(p,state),false);
  assert.equal(shouldPrioritizeDiscovery(p,{...state,trip:10+p.stallTrips}),true);
  assert.equal(shouldPrioritizeDiscovery(p,{...state,level:120}),p.nativeRecovery);
  assert.equal(shouldPrioritizeDiscovery(p,{...state,level:120,unseenMain:false}),false);
 }
});
test('STEP2 retreat needs an actual available return item and responds to danger',()=>{
 const p=getPolicy('advanced'),state={canReturn:true,alive:6,hpRatio:.9,mpRatio:.8,hasLoot:true,isBoss:false};
 assert.equal(retreatReason(p,state),null);
 assert.equal(retreatReason(p,{...state,canReturn:false,alive:1,hpRatio:.01}),null);
 assert.equal(retreatReason(p,{...state,alive:3}),'low_survivors');
 assert.equal(retreatReason(p,{...state,hpRatio:.2}),'low_hp');
 assert.equal(retreatReason(p,{...state,hpRatio:.5,mpRatio:.04}),'low_hp_and_mp');
 assert.equal(retreatReason(p,{...state,hasLoot:false,hpRatio:.2,isBoss:false}),null);
 assert.equal(retreatReason(p,{...state,hasLoot:false,hpRatio:.2,isBoss:true}),'low_hp');
});
test('STEP2 never buys an unaffordable or duplicate feather',()=>{
 const p=getPolicy('standard');
 assert.equal(canBuyFeather(p,{count:0,price:5000,gold:7500}),true);
 assert.equal(canBuyFeather(p,{count:0,price:5000,gold:7499}),false);
 assert.equal(canBuyFeather(p,{count:1,price:5000,gold:100000}),false);
 assert.equal(canBuyFeather(p,{count:0,price:undefined,gold:100000}),false);
 assert.equal(canBuyFeather(getPolicy('beginner'),{count:0,price:5000,gold:100000}),false);
});
test('STEP2 policy rejects absent, blocked or unimplemented multi-step combat choices',()=>{
 assert.equal(choiceAllowed(undefined),false);
 for(const key of ['reason','itemChoices','civicItems','natureChoices']){
  assert.equal(choiceAllowed({[key]:key==='reason'?'not allowed':[1]}),false);
 }
 assert.equal(choiceAllowed({reason:'',itemChoices:[],civicItems:[],natureChoices:[]}),true);
});

test('progressive policy probes a legal next star if all eligible lower routes yield zero EXP',()=>{
 const p=getPolicy('advanced'),lower={node:{rank:9,level:90}},next={node:{rank:10,level:100}},far={node:{rank:10,level:101}},later={node:{rank:11,level:100}};
 const state={ready:true,maxClear:9,level:95,candidates:[lower,next,far,later],
  canGainXp:({node})=>node.level+5>95,targetLevel:({node})=>node.level};
 assert.deepEqual(xpBlockedFrontier(p,state),[next]);
 assert.deepEqual(xpBlockedFrontier(p,{...state,ready:false}),[]);
 assert.deepEqual(xpBlockedFrontier(p,{...state,canGainXp:()=>true}),[]);
 assert.deepEqual(xpBlockedFrontier(p,{...state,candidates:[lower,far,later]}),[]);
 assert.deepEqual(xpBlockedFrontier(getPolicy('standard'),state),[]);
});

test('stalled progressive policy escapes zero-XP conservative pool using nearby legal candidates',()=>{
 const safe={node:{rank:6},xp:false,target:60},near={node:{rank:7},xp:true,target:69},far={node:{rank:8},xp:true,target:81};
 const p=getPolicy('advanced'), state={stalled:true,funded:true,level:64,candidates:[safe,near,far],lowerRisk:[safe],canGainXp:x=>x.xp,targetLevel:x=>x.target};
 assert.deepEqual(xpBlockedRiskPool(p,state),[near]);
 assert.deepEqual(xpBlockedRiskPool(p,{...state,stalled:false}),[safe]);
 assert.deepEqual(xpBlockedRiskPool(p,{...state,funded:false}),[safe]);
 assert.deepEqual(xpBlockedRiskPool(p,{...state,canGainXp:()=>true}),[safe]);
 assert.deepEqual(xpBlockedRiskPool(p,{...state,canGainXp:()=>true,zeroXpStreak:p.stallTrips}),[near]);
 assert.deepEqual(xpBlockedRiskPool(p,{...state,candidates:[safe,far]}),[safe]);
 assert.deepEqual(xpBlockedRiskPool(getPolicy('standard'),state),[safe]);
});
