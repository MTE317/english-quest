import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { run } from './engine-replay.mjs';
import { sourcePair, makePairedAdapter } from './partial-pair-adapter.mjs';
import { createBattle } from '../../js/battle.js';
import { effectiveSkill } from '../../js/growth.js';
import { maxHp,maxMp } from '../../js/character.js';
import { WEIGHT_C, equipmentWeight } from '../../js/equipment-weight.js';

export const factors=['weight','c50','growth','skillMp','skillPower'];
export const all=(1<<factors.length)-1;
const nOn=n=>factors.reduce((v,_,i)=>v+Number(Boolean(n&(1<<i))),0);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const avg=xs=>xs.length?sum(xs)/xs.length:0;
const fact=n=>n===0?1:n*fact(n-1);
const numericIds=['warrior_A01','hunter_A01','hunter_A05','black_mage_A01','white_mage_A01'];
const retainCost=new Set(['base_mp','mp_by_level']);

export function makeFactorAdapter(mask,{positiveMpScale=1}={}){
  assert(Number.isSafeInteger(mask)&&mask>=0&&mask<=all);
  assert(Number.isFinite(positiveMpScale)&&positiveMpScale>=0&&positiveMpScale<=1);
  const [weight,c50,growth,skillMp,skillPower]=factors.map((_,i)=>Boolean(mask&(1<<i)));
  if(mask===0)return makePairedAdapter('control');
  const fixtureCache=new WeakMap();
  return {label:'mp-factors:'+mask+':'+positiveMpScale,fixture:(base,args)=>{
    if(!fixtureCache.has(base))fixtureCache.set(base,new Map());
    const cache=fixtureCache.get(base), k=[args.star,args.quality,args.enhancement].join(':');
    if(cache.has(k))return cache.get(k);
    const {control,partial}=sourcePair(base,args);
    // Use the fixed live fixture's learned IDs and gear. AP purchases never occur here.
    const game=structuredClone(control.g);
    const data={...base,skillRulebook:new Map(base.skillRulebook)};
    if(growth){
      data.combatRulebook=partial.data.combatRulebook;
      data.balance={...base.balance,player:partial.data.balance.player};
    }
    if(skillMp||skillPower)for(const id of numericIds){
      const before=base.skillRulebook.get(id)??{};
      const candidate=partial.data.skillRulebook.get(id);
      const next={...before.additional};
      for(const [key,value] of Object.entries(candidate.additional)){
        if((retainCost.has(key)&&skillMp)||(key==='effects_by_level'&&skillPower))next[key]=value;
      }
      if(skillMp&&positiveMpScale!==1){
        const s=base.skills.get(id);
        const m=game.party.find(q=>q.job===s.job);
        assert(m,id+' is not in the fixed party');
        next.mp_by_level=next.mp_by_level.map((cost,i)=>{
          const probe={...m,learned:[id],skillLevels:{[id]:i+1}};
          const old=effectiveSkill(base,probe,s).mp;
          assert(Number.isFinite(old)&&Number.isFinite(cost),id+' lacks base MP');
          return old+Math.min(0,cost-old)+positiveMpScale*Math.max(0,cost-old);
        });
        next.base_mp=next.mp_by_level[0];
      }
      data.skillRulebook.set(id,{...before,additional:next});
    }
    for(const m of game.party){
      if(weight)m.equipmentWeightGeneration=WEIGHT_C;
      if(weight)assert(equipmentWeight(data,m).ok,m.job);
      m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    }
    const fixture={data,g:game,applied:{mask,weight,c50,growth,skillMp,skillPower,positiveMpScale},loadout:control.loadout};
    cache.set(k,fixture);
    return fixture;
  },isIntegratedBattle:({b})=>b.mpFactorMask===mask,
  engine:{createBattle:(data,g,options)=>{
    const b=createBattle(data,g,options);
    if(c50)b.combatFormula={mode:'split',equipmentElements:'C50',enemySplit:false};
    b.mpFactorMask=mask;
    return b;
  }}};
}
export function measure(r){
  const bySkill={};
  const mpDetail=r.battles.map(b=>b.mpDetail);
  for(const b of mpDetail)for(const [id,row] of Object.entries(b.skill)){
    const x=bySkill[id]??={uses:0,quotes:0,net:0,grossPaid:0,paidEvents:0};
    x.uses+=row.uses;x.quotes+=row.quotes;x.net+=row.actorNetSpent;x.grossPaid+=row.grossPaid;x.paidEvents+=row.paidEvents;
  }
  return {clear:Number(r.outcome==='clear'),battles:r.battles.length,questions:sum(r.battles.map(b=>b.questions)),
    uses:sum(Object.values(bySkill).map(x=>x.uses)),quotes:sum(Object.values(bySkill).map(x=>x.quotes)),
    grossPaid:sum(Object.values(bySkill).map(x=>x.grossPaid)),paidEvents:sum(Object.values(bySkill).map(x=>x.paidEvents)),
    actorSpentNet:sum(r.battles.map(b=>b.spentMpNet)),
    normalActions:sum(mpDetail.map(x=>x.normalActions)),
    normalNet:sum(mpDetail.map(x=>x.normalCommandNetMp)),
    skillPartyNet:sum(mpDetail.map(x=>x.skillCommandNetMp)),
    otherCommandNet:sum(mpDetail.map(x=>x.otherCommandNetMp)),
    turnNet:sum(mpDetail.map(x=>x.turnBoundaryNetMp)),
    postWinNet:sum(mpDetail.map(x=>x.postWinNetMp)),
    startMp:r.start.mp,endMp:r.end.mp,endMinusStart:r.end.mp-r.start.mp,bySkill};
}
const identities=r=>[r.star,r.scope,r.seed,r.accuracy,r.enemies];
function reconcile(row){
  const m=measure(row);
  assert.equal(m.endMinusStart,m.normalNet+m.skillPartyNet+m.otherCommandNet+m.turnNet+m.postWinNet);
  if(row.outcome==='blocked')throw Error('Comparison encountered blocked command');
  return m;
}
const metricNames=['clear','questions','uses','quotes','grossPaid','paidEvents','actorSpentNet','normalActions','normalNet','skillPartyNet','otherCommandNet',
  'turnNet','postWinNet','startMp','endMp','endMinusStart'];
const meanRow=xs=>Object.fromEntries(metricNames.map(k=>[k,avg(xs.map(x=>x[k]))]));
export function summarizeArms(arms, partial, inputs){
  const fixed=arms[0].rows.map(identities);
  for(const arm of [...arms,partial])assert.deepEqual(arm.rows.map(identities),fixed);
  const measurements=[...arms,partial].map(arm=>arm.rows.map(reconcile)), perArm=measurements.map(meanRow);
  const [live,full]=[perArm[0],perArm[all]], priorPartial=perArm[all+1];
  const priorDifference=Object.fromEntries(metricNames.map(k=>[k,priorPartial[k]-full[k]]));
  const impacts={};
  for(const k of metricNames){
    impacts[k]=Object.fromEntries(factors.map((name,i)=>{
      let s=0;
      for(let x=0;x<=all;x++)if(!((1<<i)&x)){
        const on=nOn(x), w=fact(on)*fact(factors.length-on-1)/fact(factors.length);
        s+=w*(perArm[x|(1<<i)][k]-perArm[x][k]);
      }
      return [name,s];
    }));
    assert(Math.abs(sum(Object.values(impacts[k]))-(full[k]-live[k]))<1e-8);
  }
  const usage=[0,all].map(a=>{
    const result={};
    for(const r of measurements[a])for(const [id,x] of Object.entries(r.bySkill)){
      const t=result[id]??={uses:0,quotes:0,net:0,grossPaid:0,paidEvents:0};
      for(const k of Object.keys(t))t[k]+=x[k];
    }
    return result;
  });
  const ids=[...new Set(usage.flatMap(x=>Object.keys(x)))].sort();
  const bySkill=ids.map(id=>{
    const [l,r]=usage.map(x=>x[id]??{uses:0,quotes:0,net:0,grossPaid:0,paidEvents:0});
    const lp=l.uses?l.net/l.uses:r.uses?r.net/r.uses:0;
    const rp=r.uses?r.net/r.uses:lp;
    const n=fixed.length;
    return {id,live:l,full:r,avgUses:[l.uses/n,r.uses/n],avgNetCost:[lp,rp],
      avgDeltaNet:(r.net-l.net)/n,usageContribution:(r.uses-l.uses)*(lp+rp)/2/n,
      priceContribution:(rp-lp)*(r.uses+l.uses)/2/n};
  }).sort((x,y)=>Math.abs(y.avgDeltaNet)-Math.abs(x.avgDeltaNet));
  assert(Math.abs(sum(bySkill.map(x=>x.usageContribution+x.priceContribution))-(full.actorSpentNet-live.actorSpentNet))<1e-8);
  const residualCases=measurements[all].filter((r,i)=>metricNames.some(k=>r[k]!==measurements[all+1][i][k])).length;
  return {inputs,factors,casesPerArm:fixed.length,trials:fixed.length*(arms.length+1),
    battles:sum(measurements.flatMap(rows=>rows.map(x=>x.battles))),perArm,priorDifference,residualCases,impacts,bySkill};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=Object.fromEntries(process.argv.slice(2).map(x=>x.slice(2).split('=')));
  const inputs={stars:(args.stars??'1,2,3,4,5,6,7').split(',').map(Number),
    scopes:['expedition'],accuracy:(args.accuracy??'.8').split(',').map(Number),samples:Number(args.samples??2),
    quality:args.quality??'rare',enhancement:Number(args.enhancement??0),mpDetail:true};
  if(args.sensitivity==='yes'){
    const scales=[0,.5,1], rows=[];
    for(const scale of scales){
      const trial=await run({...inputs,adapter:makeFactorAdapter(all,{positiveMpScale:scale})});
      if(rows.length)assert.deepEqual(trial.rows.map(identities),rows[0].identity);
      const measured=trial.rows.map(reconcile);
      rows.push({scale,identity:trial.rows.map(identities),total:meanRow(measured),
        cases:measured.length,minEndMp:Math.min(...measured.map(x=>x.endMp))});
    }
    console.log(JSON.stringify({inputs,rows:rows.map(({identity,...r})=>r)},null,2));
  }else{
  const arms=[];
  for(let mask=0;mask<=all;mask++){
    arms.push(await run({...inputs,adapter:makeFactorAdapter(mask)}));
    console.error('finished '+mask);
  }
  const partial=await run({...inputs,adapter:makePairedAdapter('partial')});
  console.log(JSON.stringify(summarizeArms(arms,partial,inputs),null,2));
  }
}
