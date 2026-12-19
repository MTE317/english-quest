// Assembles exact-head campaign outputs. No inferred or backfilled stage.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {selectStates,validateSeries} from '../difficulty-step5/select.mjs';
const [head,out,...files]=process.argv.slice(2);
assert.match(head,/^[0-9a-f]{40}$/);
assert(out&&files.length);
const snapshots=[], arena=[], campaigns=[];
for(const f of files){
 const name=f.split('/').at(-2);
 assert.match(name,/^stages-(standard|normal-only|fast|beginner|tactical|collector)-(65|80|95)-(balanced|physical|magic|defense|control)-(4501|4701)$/);
 const j=JSON.parse(readFileSync(f,'utf8'));
 assert.equal(j.commit,head);
 assert.equal(j.economyStep4.arm,'A');
 assert.equal(j.publicAudit,true);
 for(const p of Object.values(j.results))for(const r of p.runs){
  const key=[name,r.seedIndex].join(':');
  const finish=r.naturalAcceptance.clears.find(c=>c.star===7&&c.site===j.goalIds.at(-1)&&c.bossDefeated);
  campaigns.push({key,profile:p.profile,rate:p.rate,battles:r.battles,clear:Boolean(finish),firstClearBattle:finish?.battle??null,
   arrivedAtSeven:Boolean(r.naturalAcceptance.arrival['7']),halt:r.halt,censor:r.censor});
  for(const s of r.step5Snapshots){
   assert.equal(s.source.campaignCommit,head);
   assert.equal(s.diary,false);
   assert.equal(s.metrics.apRemaining.length,6);
   for(let i=0;i<6;i++)assert.equal(s.metrics.apStarting[i]+s.metrics.apEarned[i]-s.metrics.apSpent[i],s.game.party[i].ap);
   snapshots.push({...s,id:[key,s.star,s.stage].join(':'),source:{...s.source,route:name}});
  }
  const counts=[9,9,9,9,6], winners=new Set();
  const attempts=r.eq683.arena??[];
  for(const a of attempts){
   assert.equal(a.tier,winners.size+1,'arena must not assume rewards before first victory');
   if(a.outcome==='win'){assert.equal(a.newJobs,counts[a.tier-1]);winners.add(a.tier);}
   else assert.equal(a.newJobs,0);
   arena.push({key,profile:p.profile,rate:p.rate,...a});
  }
 }
}
assert.equal(new Set(campaigns.map(c=>c.key)).size,campaigns.length);
validateSeries(snapshots);
const selected=selectStates(snapshots);
const cells=Object.fromEntries(Array.from({length:35},(_,i)=>{
 const star=1+Math.floor(i/5),stage='S'+i%5;
 return [star+'/'+stage,selected.filter(s=>s.star===star&&s.stage===stage).length];
}));
writeFileSync(out,selected.map(s=>JSON.stringify(s)).join('\n')+'\n');
writeFileSync(out+'.audit.json',JSON.stringify({head,campaigns,arena,cells},null,2)+'\n');
console.log(JSON.stringify({campaigns:campaigns.length,snapshots:snapshots.length,selected:selected.length,cells,arena:arena.length}));
