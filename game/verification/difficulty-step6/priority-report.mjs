import { readFileSync,writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const median=xs=>{
  const a=xs.filter(Number.isFinite).sort((x,y)=>x-y),m=Math.floor(a.length/2);
  return a.length?a.length%2?a[m]:(a[m-1]+a[m])/2:null;
};
export function targetMatch(row) {return row.check==='expedition'?(row.targetEnemy??null):row.role;}
export function matchingKey(r){return JSON.stringify([r.star,r.stage,r.check,r.role,r.partySeed,r.seed,r.accuracy]);}
const isWin=r=>r.check==='expedition'?r.outcome==='clear':r.outcome==='win';
const opening=r=>r.check==='expedition'?null:r.initialDamagePct;
const point=(n,sum)=>n?100*sum/n:null;
export function wilson(w,n){
  if(!n)return null;
  const p=w/n,t=1.96,mod=1+t*t/n,m=(p+t*t/(2*n))/mod;
  const half=t*Math.sqrt(p*(1-p)/n+t*t/(4*n*n))/mod;
  return [Math.max(0,100*(m-half)),Math.min(100,100*(m+half))];
}
export function summarize(rows){
  const actual=rows.filter(r=>!r.unobserved),base=actual.filter(r=>r.arm==='current');
  const map=new Map(base.map(r=>[matchingKey(r),r]));
  assert.equal(map.size,base.length,'Duplicate paired baseline');
  const groups=Map.groupBy(actual,r=>JSON.stringify([r.star,r.stage,r.role,r.check,r.arm,r.accuracy,targetMatch(r)]));
  return [...groups].map(([key,rs])=>{
    const [star,stage,role,check,arm,accuracy,target]=JSON.parse(key);
    const valid=rs.filter(r=>r.outcome!=='timeout'),timeouts=rs.length-valid.length,wins=valid.filter(isWin).length;
    const against=valid.map(r=>[r,map.get(matchingKey(r))]).filter(([,a])=>a&&a.outcome!=='timeout');
    const bossArrivals=rs.filter(r=>r.bossReached),midArrivals=rs.filter(r=>r.midbossReached);
    return {star,stage,role,check,arm,accuracy,target,series:new Set(rs.map(r=>r.partySeed)).size,n:valid.length,wins,timeouts,
      winPct:point(valid.length,wins),wilson95:wilson(wins,valid.length),
      pairs:against.length,improved:against.filter(([r,a])=>isWin(r)&&!isWin(a)).length,worsened:against.filter(([r,a])=>!isWin(r)&&isWin(a)).length,
      rounds:median(valid.map(r=>r.rounds)),questions:median(valid.map(r=>r.questions)),
      openingDamagePct:median(valid.map(opening)),
      pairedOpeningDelta:median(against.map(([r,a])=>Number.isFinite(opening(r))&&Number.isFinite(opening(a))?opening(r)-opening(a):null)),
      initialEnemyActions:median(valid.map(r=>r.enemiesBeforeFirstAlly)),blocked:valid.reduce((a,r)=>a+(r.blocked??0),0),
      hpBefore:median(valid.map(r=>r.hpBefore)),mpBefore:median(valid.map(r=>r.mpBefore)),
      hpSpent:median(valid.map(r=>r.hpSpent)),mpSpent:median(valid.map(r=>r.mpSpent)),
      itemsUsed:median(valid.map(r=>r.itemsUsed)),guards:median(valid.map(r=>r.guards)),knockouts:median(valid.map(r=>r.knockouts)),
      disables:median(valid.map(r=>r.incapacitations)),paidGold:median(valid.map(r=>(r.paid??[]).reduce((a,b)=>a+b.gold,0))),
      siteReached:check==='expedition'?rs.filter(r=>r.siteReached).length:null,
      midArrivals:check==='expedition'?midArrivals.length:null,midWins:check==='expedition'?midArrivals.filter(r=>r.midbossWon).length:null,
      bossArrivals:check==='expedition'?bossArrivals.length:null,bossWins:check==='expedition'?bossArrivals.filter(r=>r.bossWon).length:null,
      wipe:check==='expedition'?rs.filter(r=>r.wiped).length:null,
    };
  }).sort((a,b)=>a.star-b.star||a.stage.localeCompare(b.stage)||a.role.localeCompare(b.role)||a.check.localeCompare(b.check)||a.arm.localeCompare(b.arm));
}
export function chronology(rows) {
  const rows2=rows.filter(r=>r.arm==='current'&&r.check!=='observed-arrival'&&!r.unobserved&&r.outcome!=='timeout');
  const t=new Map(rows2.filter(r=>r.stage==='S1').map(r=>[matchingKey({...r,stage:'MATCH'}),r]));
  return [...Map.groupBy(rows2.filter(r=>r.stage==='S2'),r=>[r.star,r.check,r.role,r.accuracy].join('|'))].map(([key,subset])=>{
    const [star,check,role,accuracy]=key.split('|'),pairs=subset.flatMap(r=>{
      const b=t.get(matchingKey({...r,stage:'MATCH'}));return b?[[b,r]]:[];
    });
    return {star:Number(star),check,role,accuracy:Number(accuracy),series:new Set(pairs.map(([a])=>a.partySeed)).size,
      pairs:pairs.length,S1wins:pairs.filter(([a])=>isWin(a)).length,S2wins:pairs.filter(([,b])=>isWin(b)).length,
      improved:pairs.filter(([a,b])=>!isWin(a)&&isWin(b)).length,worsened:pairs.filter(([a,b])=>isWin(a)&&!isWin(b)).length,
      S1BattleCount:median(pairs.map(([a])=>a.battleCount)),S2BattleCount:median(pairs.map(([,b])=>b.battleCount)),
      S1hp:median(pairs.map(([a])=>a.hpBefore)),S2hp:median(pairs.map(([,b])=>b.hpBefore)),
      S1mp:median(pairs.map(([a])=>a.mpBefore)),S2mp:median(pairs.map(([,b])=>b.mpBefore))};
  });
}
function run(){
  const [output,...inputs]=process.argv.slice(2);assert(output&&inputs.length,'usage: priority-report.mjs REPORT.json TRIALS.jsonl ...');
  const rows=inputs.flatMap(p=>readFileSync(p,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse));
  writeFileSync(output,JSON.stringify({trials:rows.length,unobserved:rows.filter(r=>r.unobserved),groups:summarize(rows),pairedStages:chronology(rows)},null,2)+'\n');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run();
