import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const STARS=[1,2,3,4,5,6,7];
const FINAL='map5_null_azravel';
const SEEDS=Array.from({length:12},(_,i)=>i+1);
const count=(xs,f)=>xs.filter(f).length;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const avg=xs=>xs.length?sum(xs)/xs.length:null;
const median=xs=>{
 const a=xs.filter(Number.isFinite).sort((x,y)=>x-y), i=Math.floor(a.length/2);
 return a.length?(a.length%2?a[i]:(a[i-1]+a[i])/2):null;
};
const sumValues=x=>Array.isArray(x)?sum(x):sum(Object.values(x??{}));
const classify=(k,n,source)=>({key:k,quantity:n,source});
const pair=(a,b,f)=>[...a].flatMap(([seed,x])=>b.has(seed)?[f(x,b.get(seed))]:[]);
const getOpts=doc=>doc.economyStep4??doc.step4;
const why=(x,k)=>x?.kind??k;
const uniq=xs=>new Set(xs).size;

export function collect(files,{sha,multiSha,groups,seeds=SEEDS,limit=300}={}){
 const found=new Map();
 for(const [name,doc] of Object.entries(files)){
  const cfg=getOpts(doc);
  assert.ok(cfg?.arm,name+' missing STEP4 arm');
  assert.equal(doc.publicAudit,true,name);
  assert.equal(doc.limit,limit,name);
  if(sha)assert.equal(doc.commit,cfg.policy==='multi'&&multiSha?multiSha:sha,name+' tested commit');
  for(const [label,profile] of Object.entries(doc.results??{})){
   assert.equal(profile.rate,.8,name+' wrong answer rate');
   if(cfg.policy!=='diary') assert.ok(!profile.hours,name+' diary mixed into basic conditions');
   const policy=cfg.policy==='optional'?'optional:'+cfg.optional:cfg.policy??'main';
   const key=[cfg.arm,policy,cfg.profile??profile.profile??label].join('/');
   const dest=found.get(key)??{arm:cfg.arm,policy,profile:cfg.profile??profile.profile??label, runs:new Map()};
   for(const run of profile.runs){
    assert.equal(run.campaignSeed,Math.imul(run.seedIndex,0x9e3779b1)>>>0,name+' mismatched seed formula');
    assert.ok(!dest.runs.has(run.seedIndex),key+' duplicate '+run.seedIndex);
    const ledger=run.economyStep4??run.step4;
    assert.ok(ledger,key+' missing STEP4 data');
    if(ledger.initial){
     assert.equal(ledger.initial.gold+sum(ledger.events.map(e=>e.gold??0)),ledger.final.gold,key+' gold balance');
     for(const [i,n] of ledger.initial.ap.entries()){
      assert.equal(n+sum(ledger.events.map(e=>e.ap?.[i]??0)),ledger.final.ap[i],key+' AP balance member '+i);
     }
    }
    assert.ok(run.battles<=limit,key+' battle cap');
    if(run.growth && Object.hasOwn(run.growth,'diaryDraws')) {
     assert.equal(run.growth.diaryDraws>0,policy==='diary',key+' misclassified diary');
    }
    assert.ok(run.halt!=='battle timeout',key+' battle timeout');
    dest.runs.set(run.seedIndex,run);
   }
   found.set(key,dest);
  }
 }
 if(groups)assert.deepEqual([...found.keys()].sort(),[...groups].sort(),'missing or extra arms');
 for(const [group,x] of found)assert.deepEqual([...x.runs.keys()].sort((a,b)=>a-b),seeds,group+' incomplete seed coverage');
 return found;
}

const evidence=r=>r.economyStep4??r.step4;
const end=r=>evidence(r).final??{};
const bosses=r=>r.publicAudit?.bosses??[];
const spend=r=>evidence(r).events??[];
const hasFinal=(r,won=false)=>bosses(r).some(b=>b.id===FINAL&&(!won||b.outcome==='win'));
const stage=(r,s,k)=>evidence(r).checkpoints?.[s]?.[k];
const apBalance=x=>x?.ap==null?null:sumValues(x.ap);
const skillPayments=r=>spend(r).flatMap(e=>(e.skillCost??[]).flat());
const slots=x=>(x.members??[]).flatMap(m=>Array.isArray(m.equipped)?m.equipped:Object.keys(m.equipped??{}));
const score=x=>({
 battles:x.battles,questions:x.asked,wipes:x.wipes,trips:x.trips,gold:end(x).gold,
 ap:apBalance(end(x)),jobs:end(x).members?.length?sum(end(x).members.map(m=>m.jobs?.length??0)):null,
 learned:sum(skillPayments(x).map(s=>s.learn)),upgrades:sum(skillPayments(x).map(s=>s.upgrades)),
 slotted:uniq(slots(end(x))),fired:uniq(Object.values(evidence(x).activatedByStar??{}).flatMap(y=>Object.keys(y).filter(k=>!k.startsWith('__')))),
 goldIn:sum(spend(x).map(e=>Math.max(0,e.gold??0))),
 goldOut:sum(spend(x).filter(e=>e.kind!=='wipe').map(e=>Math.max(0,-(e.gold??0)))),
 goldLost:sum(spend(x).filter(e=>e.kind==='wipe').map(e=>Math.max(0,-(e.gold??0)))),
 battleGold:sum(spend(x).filter(e=>e.kind==='battleRewards').map(e=>e.loot?.battleGold??0)),
 bountyGold:sum(spend(x).filter(e=>e.kind==='battleRewards').map(e=>e.loot?.bountyGold??0)),
 apEarned:sum(spend(x).filter(e=>e.kind==='battleRewards').map(e=>sumValues(e.ap))),
 apSpent:sum(spend(x).map(e=>Math.max(0,-sumValues(e.ap)))),
});
const dif=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;
function funds(r,star,field){
 return spend(r).filter(x=>x.star===star).flatMap(x=>Object.entries(
  field==='grossMaterials'?(x.kind==='battleRewards'?x.loot?.materials??{}:{}):
  field==='lostMaterials'?(x.kind!=='battleRewards'?x.loot?.lostMaterials??{}:{}):x[field]??{}
 ).map(([k,n])=>classify(k,n,why(x,'unknown'))));
}

export function summarize(groups){
 const summary=[],stages=[],resources=[],cashFlow=[],skillEvidence=[],checkpoints=[];
 for(const [name,g] of groups){
  const group={arm:g.arm,policy:g.policy,profile:g.profile}, rows=[...g.runs.values()], scores=rows.map(score);
  const control=groups.get(['A',g.policy,g.profile].join('/'))??groups.get(['A','main',g.profile].join('/'));
  summary.push({group:name,...group,series:rows.length,totalFights:sum(rows.map(r=>r.battles)),finalReached:count(rows,r=>hasFinal(r)),finalWon:count(rows,r=>hasFinal(r,true)),
   ...Object.fromEntries(Object.keys(scores[0]??{}).map(k=>[k,median(scores.map(x=>x[k]))])),
   pairedQuestions:control?median(pair(g.runs,control.runs,(a,b)=>dif(a.asked,b.asked))):null,
   pairedWipes:control?median(pair(g.runs,control.runs,(a,b)=>dif(a.wipes,b.wipes))):null,
   improvedFinal:control?count(pair(g.runs,control.runs,(a,b)=>hasFinal(a,true)&&!hasFinal(b,true)),Boolean):null,
   worsenedFinal:control?count(pair(g.runs,control.runs,(a,b)=>!hasFinal(a,true)&&hasFinal(b,true)),Boolean):null});
  for(const r of rows){
   for(const star of STARS){
    for(const [id,n] of Object.entries(evidence(r).activatedByStar?.[star]??{})){
     if(!id.startsWith('__'))skillEvidence.push({...group,seed:r.seedIndex,star,skillId:id,observedActivations:n});
    }
    for(const stageName of ['entry','clear']){
     const x=stage(r,star,stageName);
     if(!x) continue;
     const events=Number.isSafeInteger(x.eventCount)?spend(r).slice(0,x.eventCount):spend(r).filter(e=>e.battle<x.battle||(e.battle===x.battle&&stageName==='clear'));
     const earned=events.filter(e=>e.kind==='battleRewards').map(e=>Math.max(0,sumValues(e.ap)));
     const used=events.filter(e=>e.ap!=null).map(e=>Math.max(0,-sumValues(e.ap)));
     checkpoints.push({...group,seed:r.seedIndex,star,stage:stageName,battle:x.battle,trip:x.trip,site:x.site,
      levels:x.levels?.join('|'),ap:apBalance(x),apEarned:sum(earned),apSpent:sum(used),gold:x.gold,
      goldIn:sum(events.map(e=>Math.max(0,e.gold??0))),goldOut:sum(events.filter(e=>e.kind!=='wipe').map(e=>Math.max(0,-(e.gold??0)))),goldLost:sum(events.filter(e=>e.kind==='wipe').map(e=>Math.max(0,-(e.gold??0)))),
      jobs:(x.members??[]).map(m=>m.job).join('|'),visitedJobCount:x.jobs?.length,
      learnedCount:sum((x.members??[]).map(m=>Object.keys(m.skills??{}).length)),
      skillUpgrades:sum((x.members??[]).flatMap(m=>Object.values(m.skills??{}).map(lv=>Math.max(0,lv-1)))),
      slottedSkillCount:slots(x).length,
      upgradedGearCount:sum((x.members??[]).flatMap(m=>Object.values(m.gear??{}).map(g=>+(g.enh>0)))),
      medianGearStar:median((x.members??[]).flatMap(m=>Object.values(m.gear??{}).map(g=>g.star)))});
    }
   }
  }
  for(const star of STARS){
   const reached=rows.filter(r=>stage(r,star,'entry')||r.firstByStar?.[star]), cleared=rows.filter(r=>stage(r,star,'clear'));
   const boss=rows.flatMap(r=>bosses(r).filter(b=>b.star===star));
   const eventFights=rows.flatMap(r=>spend(r).filter(x=>x.star===star&&(x.kind==='battleRewards'||x.kind==='battleResult')));
   const ordinary=eventFights.length?eventFights.filter(x=>x.role==='normal'):
      rows.flatMap(r=>r.step2?.byStar?.[star]?.ordinary??[]);
   const e=reached.map(r=>stage(r,star,'entry')??r.firstByStar[star]),c=cleared.map(r=>stage(r,star,'clear'));
   stages.push({...group,star,reached:reached.length,cleared:cleared.length,bossAttempts:boss.length,bossWins:count(boss,b=>b.outcome==='win'),
    bossQuestions:median(boss.map(b=>b.questions)),ordinaryFights:ordinary.length,ordinaryWins:count(ordinary,b=>b.outcome==='win'||b.win),
    entryLevel:median(e.map(x=>median(x.levels??(x.party??[]).map(m=>m.lv)))),clearLevel:median(c.map(x=>median(x.levels??[]))),
    entryGold:median(e.map(x=>x.gold)),clearGold:median(c.map(x=>x.gold)),entryAp:median(e.map(apBalance)),clearAp:median(c.map(apBalance)),
    totalFights:sum(rows.map(r=>r.byStar?.[star]?.rounds?.length??0)),totalQuestions:sum(rows.map(r=>sum(r.byStar?.[star]?.questions??[]))),
    gearUpdateSeries:count(rows,r=>r.publicAudit?.firstUpdateByStar?.[star]),gearUpdateBattle:median(rows.map(r=>r.publicAudit?.firstUpdateByStar?.[star]?.battle)),
   });
   for(const field of ['materials','items','grossMaterials','lostMaterials']){
    const pairs=reached.map(r=>funds(r,star,field)), keys=[...new Set(pairs.flat().map(x=>x.key))].sort();
    for(const id of keys){
     const positive=x=>sum(x.filter(y=>y.key===id&&y.quantity>0).map(y=>y.quantity));
     const negative=x=>sum(x.filter(y=>y.key===id&&y.quantity<0).map(y=>-y.quantity));
     const denomination=[...new Set(pairs.flat().filter(y=>y.key===id).map(y=>y.source))].sort();
     for(const reason of ['ALL',...denomination]){const a=reason==='ALL'?pairs:pairs.map(x=>x.filter(y=>y.source===reason));
      resources.push({...group,star,field,id,reason,reached:reached.length,receivedTotal:sum(a.map(positive)),spentTotal:sum(a.map(negative)),receivedMedian:median(a.map(positive)),spentMedian:median(a.map(negative)),
       entryMedian:reason==='ALL'&&!field.endsWith('Materials')?median(e.map(x=>x[field]?.[id]??0)):null,clearMedian:reason==='ALL'&&!field.endsWith('Materials')?median(c.map(x=>x[field]?.[id]??0)):null});
     }
    }
   }
   const events=reached.map(r=>spend(r).filter(x=>x.star===star));
   for(const reason of [...new Set(events.flat().map(x=>why(x,'unknown')))].sort()){
    const values=events.map(xs=>xs.filter(x=>why(x,'unknown')===reason).map(x=>x.gold??0));
    const inflows=values.map(xs=>sum(xs.filter(x=>x>0))),outflows=values.map(xs=>-sum(xs.filter(x=>x<0)));
    cashFlow.push({...group,star,reason,reached:reached.length,inflow:sum(inflows),outflow:sum(outflows),medianInflow:median(inflows),medianOutflow:median(outflows)});
   }
  }
 }
 return {summary,stages,resources,cashFlow,skillEvidence,checkpoints};
}

export const csv=rows=>{
 const columns=[...new Set(rows.flatMap(Object.keys))];
 const escape=x=>x==null?'':/[",\r\n]/.test(String(x))?'"'+String(x).replaceAll('"','""')+'"':String(x);
 return [columns.join(','),...rows.map(r=>columns.map(c=>escape(r[c])).join(','))].join('\n')+'\n';
};

export function surveySvg(summary){
 const rows=summary.filter(r=>r.profile==='standard' && r.policy==='main');
 const W=960,H=80+rows.length*40;
 const label=(x,y,s,opts='')=>`<text x="${x}" y="${y}" ${opts}>${String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')}</text>`;
 return ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Standard natural progression comparison">','<rect width="100%" height="100%" fill="#fff"/>','<g font-family="system-ui, sans-serif" fill="#172033" font-size="15">',label(24,28,'STEP4 • Standard natural progression (paired campaigns)','font-size="22" font-weight="bold"'),label(170,56,'Final boss clears / all runs'),label(435,56,'Median questions'),label(735,56,'Median wipes'),
 ...rows.flatMap((r,i)=>{const y=69+i*40, tw=r.finalWon/r.series*150;return [label(25,y+17,r.arm),`<rect x="170" y="${y+2}" width="150" height="18" fill="#e6edf6"/><rect x="170" y="${y+2}" width="${tw}" height="18" fill="#316cba"/>`,label(330,y+17,r.finalWon+'/'+r.series),label(435,y+17,r.questions??'—'),label(735,y+17,r.wipes??'—')]}),'</g></svg>'].join('\n')+'\n';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [sha,out,...paths]=process.argv.slice(2); assert.match(sha??'',/^[a-f0-9]{40}$/);assert.ok(paths.length);
 const groups=process.env.EQ_STEP4_GROUPS?.split(',');assert.ok(groups?.length,'Set EQ_STEP4_GROUPS to the expected arm/policy/profile keys.');
 const files=Object.fromEntries(paths.map(p=>[p,JSON.parse(readFileSync(p,'utf8'))]));
 const multiSha=process.env.EQ_STEP4_MULTI_SHA;
 if(multiSha)assert.match(multiSha,/^[a-f0-9]{40}$/);
 const result=summarize(collect(files,{sha,multiSha,groups}));
 mkdirSync(out,{recursive:true});
 for(const [name,rows] of Object.entries(result))writeFileSync(join(out,name+'.csv'),csv(rows));
 writeFileSync(join(out,'campaign-comparison.svg'),surveySvg(result.summary));
 console.log(JSON.stringify({sha,multiSha:multiSha??sha,series:sum(result.summary.map(x=>x.series)),fights:sum(result.summary.map(x=>x.totalFights)),summary:result.summary},null,2));
}
