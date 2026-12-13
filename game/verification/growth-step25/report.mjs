import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collect,report} from '../growth-step2/report.mjs';
import {gearFlowReport} from '../growth-step2/gear-flow-report.mjs';
import {summarize} from '../growth-step1/curve.mjs';

const profiles=['beginner','standard','expert'], arms=['A','C','P','P-prepared-feather'];
const expected=profiles.flatMap(p=>arms.map(k=>p+'/'+k));
const baseline='fe2669746f04232dc913025e2bb3445162ccf5c1';
const standardC='7abe6b0b483f019c7935b25a8bd87db85bc1e29b';
const [testedCommit,...paths]=process.argv.slice(2);assert.match(testedCommit,/^[a-f0-9]{40}$/);
const entries=Object.fromEntries(paths.map(p=>[p,JSON.parse(readFileSync(p,'utf8'))]));
for(const [p,doc] of Object.entries(entries)){
 assert.equal(doc.publicAudit,true,p);
 assert.equal(doc.branchAudit,true,p);
 assert.equal(doc.limit,300,p);
 for(const arm of Object.values(doc.results)){
  assert.equal(arm.rate,.8,p);
  assert.ok(!arm.hours,p);
  for(const run of arm.runs){
   assert.equal(run.growth.diaryDraws,0,p);
   assert.equal(run.campaignSeed,Math.imul(run.seedIndex,0x9e3779b1)>>>0,p);
  }
 }
}
const byGroup=collect(entries,{expected});
for(const key of expected){
 const a=byGroup.get(key);
 const reused=key.endsWith('/A')?baseline:key==='standard/C'?standardC:testedCommit;
 assert.ok(a.commits.has(reused),key+' unexpected verification baseline');
}
const measurements=report(byGroup), gear=gearFlowReport(byGroup), checks={};
const finite=xs=>summarize(xs.filter(Number.isFinite));
for(const p of profiles){
 const ctrl=byGroup.get(p+'/A').rows;
 const small=x=>['1','2','3','4'].map(k=>{
  const y=x.firstByStar[k];
  return y&&[y.site,y.battle,y.questions,y.party.map(m=>[m.lv,m.xp,m.ap])];
 });
 for(const k of arms){
  const key=p+'/'+k,v=byGroup.get(key).rows;
  const rows=[...v.values()].map(x=>x.run);
  const identical=rows.filter(x=>JSON.stringify(small(x))===JSON.stringify(small(ctrl.get(x.seedIndex).run))).length;
  const ordinaryEarly=rows.map(x=>Object.values(x.step2.byStar).flatMap(y=>y.ordinary).filter(f=>f.battle<=25));
  const earlyWins=ordinaryEarly.flat().filter(x=>x.win).length;
  const lateStars=rows.flatMap(x=>Object.entries(x.publicAudit.firstUpdateByStar).filter(([s])=>s==='7').map(([,y])=>y.battle));
  checks[key]={sameOpening:identical,earlyOrdinaryWins:earlyWins,earlyOrdinaryFights:ordinaryEarly.flat().length,
   skillsLearned:finite(rows.map(x=>x.policy.skillsLearned)),skillUpgrades:finite(rows.map(x=>x.policy.skillUpgrades)),
   medianStar7Equip:finite(lateStars),
   hasStar7AtHorizon:rows.filter(x=>x.publicAudit.firstUpdateByStar['7']).length,
   paidFeathers:gear[key].featherPrepared,
   totalFights:rows.reduce((a,b)=>a+b.battles,0)};
 }
}
console.log(JSON.stringify({measurements,gear,checks},null,2));
