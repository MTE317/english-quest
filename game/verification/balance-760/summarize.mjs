import assert from 'node:assert/strict';
import { basename, dirname } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { selectStates, validateSeries } from '../difficulty-step5/select.mjs';

const [commit, prefix, ...files] = process.argv.slice(2);
assert.match(commit, /^[0-9a-f]{40}$/);
assert(prefix && files.length);
const runs=[], snapshots=[], seen=new Set();
const maxStar=7;
const counts=[9,9,9,9,6];
const sum = a => a.reduce((x,y)=>x+y,0);
const stat = (xs) => {
  const sorted=xs.filter(Number.isFinite).sort((a,b)=>a-b);
  const n=sorted.length;
  return n?{n,p50:(sorted[(n-1)>>1]+sorted[n>>1])/2,p90:sorted[Math.ceil(n*.9)-1]}:{n:0,p50:null,p90:null};
};

for (const file of files) {
  const label=basename(dirname(file));
  const match=/^natural-(normal-only|standard|tactical)-(65|80|95)-(balanced|physical|magic|defense|control)$/.exec(label);
  assert(match,'invalid campaign artifact '+label);
  const [,policy,rateLabel,composition]=match;
  const profile=policy==='tactical'?'expert':'standard';
  const data=JSON.parse(readFileSync(file,'utf8'));
  assert.equal(data.commit,commit);
  assert.equal(data.economyStep4.arm,'A');
  assert.equal(data.publicAudit,true);
  assert.deepEqual(Object.keys(data.results),[profile],'unexpected engine profile '+label);
  const cohort=data.results[profile];
  assert.equal(Math.round(cohort.rate*100),Number(rateLabel));
  for(const run of cohort.runs){
    const natural=run.naturalAcceptance, comp=natural.composition??'balanced';
    assert.equal(comp,composition);
    const key=[policy,rateLabel,comp,run.seedIndex].join(':');
    assert(!seen.has(key),'duplicate campaign '+key);
    seen.add(key);
    const missing=run.battles-natural.fights.length;
    assert(missing===0||(missing===1&&run.halt==='battle timeout'),'incomplete fight ledger '+key);
    const end=natural.clears.find(c=>c.star===7&&c.site===data.goalIds.at(-1)&&c.bossDefeated);
    const won=new Set();
    for(const ar of run.eq683.arena){
      assert.equal(ar.tier, won.size+1);
      assert.equal(ar.newJobs,ar.outcome==='win'?counts[ar.tier-1]:0);
      if(ar.outcome==='win')won.add(ar.tier);
    }
    const ledger=run.economyStep4;
    const resources={};
    for(const ev of ledger.events){
      const k=ev.star??0, row=resources[k]??={};
      const entry=row[ev.kind]??={gold:0,ap:0,actions:0,materials:{},items:{}};
      entry.gold+=ev.gold??0; entry.ap+=sum(ev.ap??[]); entry.actions++;
      for(const kind of ['materials','items'])for(const [id,delta] of Object.entries(ev[kind]??{})){
        entry[kind][id]=(entry[kind][id]??0)+delta;
      }
    }
    for(const s of run.step5Snapshots){
      assert.equal(s.source.campaignCommit,commit);
      assert(s.game.party.length===6&&!s.diary&&!s.source.synthetic);
      for(let i=0;i<6;i++)assert.equal(s.metrics.apStarting[i]+s.metrics.apEarned[i]-s.metrics.apSpent[i],s.game.party[i].ap);
      snapshots.push({...s,source:{...s.source,route:key}});
    }
    const stars=Object.fromEntries(Array.from({length:maxStar},(_,i)=>{
      const star=i+1, arrived=natural.arrival[star], fs=natural.fights.filter(f=>f.star===star);
      const eq=natural.gearUpdates.filter(g=>g.star===star&&g.type==='equip'&&!g.starter);
      const boss=fs.filter(f=>f.finalBoss);
      return [star,{entry:arrived?.battle??null,arrivalLv:arrived?stat(arrived.levels).p50:null,
        firstGear:eq[0]?.battle??null,membersEquipped:new Set(eq.map(g=>g.member)).size,
        battles:fs.length,questions:sum(fs.map(f=>f.questions)),rounds:stat(fs.map(f=>f.rounds)),
        losses:fs.filter(f=>f.result==='loss').length, lowerStarRevisits:fs.filter(f=>f.lowerStarRevisit).length,
        lastBoss:boss.at(-1)?.result??null,bossQuestions:stat(boss.map(f=>f.questions)),
        checkpoints:ledger.checkpoints?.[star]??null}];
    }));
    runs.push({key,policy,profile:cohort.profile,rate:Math.round(cohort.rate*100),composition:comp,
      questions:run.asked, battles:run.battles, unloggedTimeout:missing,wipes:run.wipes,finishAt:end?.battle??null,
      censor:end?null:run.censor,arena:run.eq683.arena,resources, final:{level:run.final.level,
        ap:ledger.final.ap,gold:ledger.final.gold,stock:run.final.stock},
      visitedSites:[...new Set(natural.fights.map(f=>f.site))],stars});
  }
}
assert.equal(runs.length,52,'expected all 52 campaign series');
assert.equal(new Set(runs.map(r=>[r.policy,r.rate,r.composition].join('/'))).size,13);
validateSeries(snapshots);
const selected=selectStates(snapshots);
const coverage={};
for(let star=1;star<=maxStar;star++)for(let stage=0;stage<=4;stage++){
  coverage[star+'/S'+stage]=selected.filter(s=>s.star===star&&s.stage==='S'+stage).length;
}
const summary=Object.fromEntries([...Map.groupBy(runs,r=>[r.policy,r.rate,r.composition].join('/'))].map(([key,rows])=>[key,{
  n:rows.length,clears:rows.filter(r=>r.finishAt!==null).length,arrival7:rows.filter(r=>r.stars[7].entry!==null).length,
  finishedBattle:stat(rows.map(r=>r.finishAt)),questions:stat(rows.map(r=>r.questions)),wipes:stat(rows.map(r=>r.wipes)),
  stars:Object.fromEntries(Array.from({length:maxStar},(_,i)=>{const s=i+1;return[s,{
    entry:stat(rows.map(r=>r.stars[s].entry)),level:stat(rows.map(r=>r.stars[s].arrivalLv)),
    equip:stat(rows.map(r=>r.stars[s].firstGear))}];}))
}]));
const out={commit,coverage,selected:selected.length,sourceStates:snapshots.length,summary,runs};
writeFileSync(prefix+'.json',JSON.stringify(out,null,2)+'\n');
writeFileSync(prefix+'.parties.jsonl',selected.map(s=>JSON.stringify(s)).join('\n')+'\n');
console.log(JSON.stringify({commit,coverage,selected:selected.length,campaigns:runs.length,summary}));
