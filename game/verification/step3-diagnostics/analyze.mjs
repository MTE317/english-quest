// STEP3 verification-only diagnosis. No production imports or tuning.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const BASE='f6ff56c30a18431e440d42fd6a198c705b7843df';
export const RUNNER='818cf117b5d115ddcb66176101b6652db7a603e821f0e687da04587c4a6e728e';
export const PROFILES=['beginner','standard','advanced','completionist'];
export const ACCURACIES=[1,.9,.8,.7];
export const SEEDS=['long-a','long-b'];
const CAP=new Set(['trip_limit','battle_limit','wall_time_limit']);
const ROLES=['normal','strong','midboss','boss','bounty'];
// Pinned engine early-encounter-balance.js factors [1,1,.45,.20,.05].
// One-star differences are normal progression, not a gap multiplier.
export const requiredGearLevel=star=>Math.max(1,(Number(star)-1)*10);
export function weaponPenaltyShare(star,weapons){
 if(!Array.isArray(weapons)||weapons.length!==6||!weapons.every(n=>Number.isInteger(n)&&n>=1))return null;
 return Number(star)>=2?weapons.filter(n=>Number(star)-n>=2).length/6:0;
}
const ratio=(n,d)=>d>0?n/d:null;
const median=xs=>{const a=xs.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;};
const sum=(xs,k)=>xs.reduce((n,x)=>n+x[k],0);
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const id=(s,p,a)=>[s,p,a].join('/');
const metric=(xs,fn)=>{const vals=xs.map(fn).filter(Number.isFinite);return {n:vals.length,median:median(vals),min:vals.length?Math.min(...vals):null,max:vals.length?Math.max(...vals):null};};
const percent=v=>v==null?'—':(v*100).toFixed(1)+'%';
const number=v=>v==null?'—':Number(v.toFixed(2)).toLocaleString('en-US');
const rowState=(row,reason)=>({seed:row.seed,profile:row.profile,accuracy:row.accuracy,status:row.status,reason,trip:row.trip,reachedClearedStar:row.reachedClearedStar,highestAttemptedStar:row.highestAttemptedStar,complete:false});

// Long-job errors/blocked actions are kept visible but excluded from gameplay estimates.
// Only valid committed prefixes of explicit caps are quantitatively compared.
export function validateCell(row,{baseline=BASE,runner=RUNNER}={}){
 const errors=[];
 const check=(condition,message)=>{if(!condition)errors.push(message);};
 check(row.baselineSHA===baseline,'baseline mismatch');
 check(row.effects==='standard','effect mode mismatch');
 check(row.consistent===true&&row.invalidTraceLines===0,'trace/checkpoint inconsistency');
 check(row.runnerConfig?.runnerSHA===runner,'runner mismatch');
 check(row.runnerConfig?.accuracy===row.accuracy&&row.runnerConfig?.seedTag===row.seed&&row.runnerConfig?.profile===row.profile&&row.runnerConfig?.effectMode===row.effects,'cell config mismatch');
 check(row.runnerConfig?.maxQuestionsPerBattle===400,'watchdog config mismatch');
 check((row.status==='map20_main_clear'||CAP.has(row.status)),'engine error, watchdog or unknown status');
 check(row.complete===(row.status==='map20_main_clear'),'clear flag/status mismatch');
 check(row.status==='wall_time_limit'?row.exitCode===124:row.exitCode===0,'unexpected exit status');
 check(integer(row.trip)&&row.trip>0,'no committed expeditions');
 check(!row.watchdog,'watchdog');
 check(integer(row.reachedClearedStar)&&row.reachedClearedStar<=12&&integer(row.highestAttemptedStar)&&row.highestAttemptedStar<=12&&row.reachedClearedStar<=row.highestAttemptedStar,'invalid progress');
 check(!row.complete||row.reachedClearedStar===12,'final clear below ★12');
 const stars=Object.entries(row.stars??{}),t=row.totals??{};
 for(const [s,x] of stars){
  check(/^(?:[1-9]|1[0-2])$/.test(s),'invalid star '+s);
  const counters=['trips','clears','losses','retreats','scouts','wipes','battles','wins','questions','correct','blockedActions','drawnGear','retainedGear','awardedAp','awardedXp','lootGold','spentEffects'];
  check(counters.every(k=>integer(x[k])),'invalid star counter '+s);
  check(Number.isSafeInteger(x.goldDelta),'invalid gold flow '+s);
  check(x.trips>0&&x.trips===x.clears+x.losses+x.retreats+x.scouts&&x.wipes<=x.losses&&x.wins<=x.battles&&x.correct<=x.questions,'star accounting '+s);
  check(Boolean(x.firstClear)===(x.clears>0)&&Boolean(x.firstAttempt),'milestones '+s);
  check(x.blockedActions===0,'blocked action '+s);
  const roles=Object.entries(x.roles??{});
  check(roles.every(([k,v])=>ROLES.includes(k)&&['battles','wins','questions','correct','knockouts','blockedActions'].every(k=>integer(v[k]))&&v.wins<=v.battles&&v.correct<=v.questions&&v.blockedActions===0),'invalid role '+s);
  for(const k of ['battles','wins','questions','correct','blockedActions'])check(sum(roles.map(([,v])=>v),k)===x[k],'role reconciliation '+s+' '+k);
  for(const bucket of ['town','materials','materialLoot','materialSpend','itemUse'])check(x[bucket]&&Object.values(x[bucket]).every(v=>Number.isSafeInteger(v)&&(bucket==='materials'||v>=0)),'invalid '+bucket+' '+s);
 }
 const xs=stars.map(([,v])=>v);
 check(sum(xs,'trips')===row.trip,'trip reconciliation');
 for(const k of ['battles','wins','questions','correct','clears','wipes'])check(sum(xs,k)===(t[k]??0),'total reconciliation '+k);
 check(sum(xs,'losses')===(t.defeats??0),'total defeats');
 check(sum(xs,'retreats')+sum(xs,'scouts')===(t.retreats??0),'total returns');
 check((t.blockedActions??0)===0,'total blocked action');
 check(Math.max(0,...stars.map(([s])=>Number(s)))===row.highestAttemptedStar,'attempted star mismatch');
 check(Math.max(0,...stars.filter(([,v])=>v.clears>0).map(([s])=>Number(s)))===row.reachedClearedStar,'cleared star mismatch');
 return [...new Set(errors)];
}

// Optional raw artifact diagnostics. The aggregate intentionally does not contain
// start AP per trip or terminal route sequence; do not invent these values.
export function deriveRaw(row,trace){
 const trips=trace.filter(r=>r.type==='trip'&&r.trip<=row.trip);
 const errors=[];
 const check=(ok,why)=>{if(!ok)errors.push(why);};
 check(trips.length===row.trip,'raw trip count');
 check(trips.every((r,i)=>r.trip===i+1&&r.baselineSHA===row.baselineSHA&&r.runnerSHA===row.runnerConfig?.runnerSHA&&r.profile===row.profile&&r.seedTag===row.seed&&r.accuracy===row.accuracy),'raw identity or ordering');
 check(sum(trips,'battles')===row.totals.battles&&sum(trips,'q')===row.totals.questions,'raw battle/question reconciliation');
 const byStar={};
 for(const r of trips){
  const s=byStar[r.star]??={apObserved:0,impliedApSpend:0,negativeApReconciliation:0,weaponStarUpgrades:0,weaponObserved:0,gearStockEnd:null,weaponPenaltyObserved:0,weaponPenaltyTrips:0,weaponPenaltyWipes:0,
    levelGateObserved:0,belowGearLevel:{trips:0,wipes:0,bossBattles:0,bossWins:0},atGearLevel:{trips:0,wipes:0,bossBattles:0,bossWins:0}};
  if(integer(r.startAp)&&integer(r.awardedAp)&&Array.isArray(r.earnedParty)&&r.earnedParty.length===6&&r.earnedParty.every(m=>integer(m.ap))){
   const cost=r.startAp+r.awardedAp-sum(r.earnedParty,'ap');s.apObserved++;
   if(cost<0)s.negativeApReconciliation++;else s.impliedApSpend+=cost;
  }
  if(Array.isArray(r.startWeaponStars)&&r.startWeaponStars.length===6&&Array.isArray(r.weapon)&&r.weapon.length===6){
   s.weaponObserved++;s.weaponStarUpgrades+=r.weapon.filter((w,i)=>w.star>r.startWeaponStars[i]).length;
  }
  // Equipped stars at settlement are a proxy for gear used in the expedition.
  const penaltyShare=weaponPenaltyShare(r.star,r.weapon?.map(w=>w?.star));
  if(penaltyShare!=null){
   s.weaponPenaltyObserved++;
   if(penaltyShare>=.5){s.weaponPenaltyTrips++;s.weaponPenaltyWipes+=Number(Boolean(r.wiped));}
  }
  if(Array.isArray(r.startLvs)&&r.startLvs.length===6&&r.startLvs.every(integer)&&Array.isArray(r.diagnostics)){
   const bucket=Math.min(...r.startLvs)<requiredGearLevel(r.star)?s.belowGearLevel:s.atGearLevel;
   s.levelGateObserved++;bucket.trips++;bucket.wipes+=Number(Boolean(r.wiped));
   for(const b of r.diagnostics)if(['boss','midboss'].includes(b.role)){
    bucket.bossBattles++;bucket.bossWins+=Number(b.outcome==='win');
   }
  }
  s.gearStockEnd=r.endGearStock??null;
 }
 const end=trips.slice(-20),first=end[0],last=end.at(-1);
 const terminal=end.length?{trips:end.length,uniqueSites:new Set(end.map(r=>r.site)).size,clears:end.filter(r=>r.outcome==='clear').length,
  losses:end.filter(r=>r.outcome==='loss').length,retreats:end.filter(r=>['retreat','scout'].includes(r.outcome)).length,
  discoveriesSinceFirstSettledTrip:last.discovered-first.discovered,regionsSinceFirstSettledTrip:last.regions-first.regions,clearedStarChange:last.reached-first.reached,
  goldDelta:sum(end,'goldDelta'),finalSiteAttempts:trips.filter(r=>r.site==='map20_void_core').length}:null;
 if(errors.length)return {available:false,errors:[...new Set(errors)]};
 return {available:true,byStar,terminal};
}

export function loadRawArtifacts(input,root){
 const result=new Map();
 for(const row of input.cells){
  // Strict artifact identity prevents traversal and cross-cell trace attribution.
  if(!SEEDS.includes(row.seed)||!PROFILES.includes(row.profile)||!ACCURACIES.includes(row.accuracy))continue;
  const key=id(row.seed,row.profile,row.accuracy);
  const file=path.join(root,`step2-long-${row.seed}-${row.profile}-${row.accuracy}`,'trace.jsonl');
  if(!fs.existsSync(file)){result.set(key,{available:false,errors:['trace missing']});continue;}
  try{
   const lines=fs.readFileSync(file,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line));
   result.set(key,deriveRaw(row,lines));
  }catch(e){result.set(key,{available:false,errors:['trace read/parse failed: '+e.message]});}
 }
 return result;
}
function starMetric(row,star){
 const s=row.stars[star];
 if(!s)return null;
 const boss=(s.roles.boss??{battles:0,wins:0}),mid=(s.roles.midboss??{battles:0,wins:0}),normal=s.roles.normal;
 // Retention is per-cell (not a ratio of independently computed medians).
 // A zero-draw trip collection gives no observable ratio.
 const retention=s.drawnGear>0&&s.retainedGear<=s.drawnGear?s.retainedGear/s.drawnGear:null;
 const entry=s.firstAttempt.weaponStars??[];
 const startGold=s.firstAttempt.gold;
 return {seed:row.seed,profile:row.profile,accuracy:row.accuracy,star:Number(star),trips:s.trips,cleared:s.clears>0,clearTrip:s.firstClear?.trip??null,firstClearQuestions:s.firstClear?.questions??null,
  battles:s.battles,battleWinRate:ratio(s.wins,s.battles),clearRate:ratio(s.clears,s.trips),wipeRate:ratio(s.wipes,s.trips),returnRate:ratio(s.retreats+s.scouts,s.trips),
  normalBattles:normal?.battles??0,normalWinRate:normal?ratio(normal.wins,normal.battles):null,
  bossBattles:boss.battles+mid.battles,bossWinRate:ratio(boss.wins+mid.wins,boss.battles+mid.battles),
  questions:s.questions,questionsPerTrip:ratio(s.questions,s.trips),questionsPerBattle:ratio(s.questions,s.battles),actualAccuracy:ratio(s.correct,s.questions),
  drawnGear:s.drawnGear,retainedGear:s.retainedGear,retention,entryWeaponCoverage:entry.length===6?entry.filter(x=>x>=Number(star)).length/6:null,
  entryWeaponPenaltyShare:weaponPenaltyShare(star,entry),
  entryBelowGearLevel:s.firstAttempt.levels?.length===6?Math.min(...s.firstAttempt.levels)<requiredGearLevel(star):null,
  goldDelta:s.goldDelta,goldPerTrip:ratio(s.goldDelta,s.trips),startGold:Number.isFinite(startGold)?startGold:null,lastGold:s.lastParty?.gold??null,
  awardedAp:s.awardedAp,awardedXp:s.awardedXp,lastPartyAp:s.lastParty?.ap??null,spentEffects:s.spentEffects,town:s.town,materials:s.materials,materialLoot:s.materialLoot,materialSpend:s.materialSpend,itemUse:s.itemUse,
  roleResults:Object.fromEntries(Object.entries(s.roles).map(([role,x])=>[role,{...x,winRate:ratio(x.wins,x.battles)}]))};
}

// Diagnostic screening only. These are not design targets or automatic nerfs.
export const RULES={
 normal_pressure:m=>m.normalBattles>=10&&m.normalWinRate<.70,
 boss_pressure:m=>m.bossBattles>=3&&m.bossWinRate<.30,
 loss_of_loot:m=>m.drawnGear>=10&&m.retention!=null&&m.retention<.35,
 wipe_pressure:m=>m.trips>=5&&m.wipeRate>=.45,
 gold_drain:m=>m.trips>=5&&m.goldDelta<0&&m.startGold>0&&-m.goldDelta>=m.startGold*.25,
 // 2+ star gap only; first attempt is a pre-equipment proxy.
 weapon_gap:m=>m.trips>=5&&m.entryWeaponPenaltyShare!=null&&m.entryWeaponPenaltyShare>=.5,
 early_entry_pressure:m=>m.raw?.levelGateObserved===m.trips&&m.raw.belowGearLevel.trips>=5&&ratio(m.raw.belowGearLevel.wipes,m.raw.belowGearLevel.trips)>=.45,
 progression_stall:m=>m.trips>=12&&!m.cleared
};

export function analyze(input,{baseline=BASE,runner=RUNNER,seeds=SEEDS,raw=new Map()}={}){
 assert(Array.isArray(input.cells),'cells array required');
 const expected=new Set(seeds.flatMap(s=>PROFILES.flatMap(p=>ACCURACIES.map(a=>id(s,p,a)))));
 const cells=new Map(),invalid=[],missing=[],valid=[];
 for(const r of input.cells){
  const key=id(r.seed,r.profile,r.accuracy);
  assert(expected.has(key),'unexpected cell '+key);assert(!cells.has(key),'duplicate cell '+key);cells.set(key,r);
  const errors=validateCell(r,{baseline,runner});
  if(errors.length)invalid.push(rowState(r,errors));else valid.push(r);
 }
 for(const key of expected)if(!cells.has(key)){const [seed,profile,accuracy]=key.split('/');missing.push({seed,profile,accuracy:Number(accuracy)});}
 const cohorts=[],stars=[],flags=[],pairs=[];
 for(const profile of PROFILES)for(const accuracy of ACCURACIES){
  const rows=valid.filter(r=>r.profile===profile&&r.accuracy===accuracy);
  const caps=rows.filter(r=>CAP.has(r.status)),cleared=rows.filter(r=>r.complete);
  cohorts.push({profile,accuracy,expected:seeds.length,valid:rows.length,missing:missing.filter(r=>r.profile===profile&&r.accuracy===accuracy).length,invalid:invalid.filter(r=>r.profile===profile&&r.accuracy===accuracy).length,
   map20Clears:cleared.length,censored:caps.length,reach12:rows.filter(r=>r.reachedClearedStar===12).length,
   clearQuestions:metric(cleared,r=>r.totals.questions),allQuestions:metric(rows,r=>r.totals.questions),allBattles:metric(rows,r=>r.totals.battles),
   regional12NotFinal:caps.filter(r=>r.finalBossStar===12).map(r=>r.seed)});
  for(let star=1;star<=12;star++){
   const ms=rows.map(r=>{
    const m=starMetric(r,star);if(!m)return null;
    const detail=raw.get(id(r.seed,r.profile,r.accuracy));
    return {...m,raw:detail?.available?detail.byStar[star]??null:null};
   }).filter(Boolean);
   const metrics={};
   for(const k of ['trips','battleWinRate','clearRate','wipeRate','returnRate','normalWinRate','bossWinRate','questions','questionsPerTrip','questionsPerBattle','firstClearQuestions','retention','entryWeaponCoverage','entryWeaponPenaltyShare','goldDelta','goldPerTrip','awardedAp','spentEffects'])metrics[k]=metric(ms,m=>m[k]);
   metrics.impliedApSpend=metric(ms,m=>m.raw&&m.raw.apObserved===m.trips&&m.raw.negativeApReconciliation===0?m.raw.impliedApSpend:null);
   metrics.weaponStarUpgrades=metric(ms,m=>m.raw&&m.raw.weaponObserved===m.trips?m.raw.weaponStarUpgrades:null);
   metrics.belowGearLevelWipeRate=metric(ms,m=>m.raw?.levelGateObserved===m.trips?ratio(m.raw.belowGearLevel.wipes,m.raw.belowGearLevel.trips):null);
   metrics.atGearLevelWipeRate=metric(ms,m=>m.raw?.levelGateObserved===m.trips?ratio(m.raw.atGearLevel.wipes,m.raw.atGearLevel.trips):null);
   metrics.weaponPenaltyTripRate=metric(ms,m=>m.raw?.weaponPenaltyObserved===m.trips?ratio(m.raw.weaponPenaltyTrips,m.trips):null);
   stars.push({profile,accuracy,star,expected:seeds.length,valid:rows.length,attempted:ms.length,cleared:ms.filter(m=>m.cleared).length,metrics,observations:ms});
   for(const [rule,predicate] of Object.entries(RULES)){
    const hits=ms.filter(predicate).map(m=>m.seed);
    if(hits.length)flags.push({profile,accuracy,star,rule,seeds:hits,attempted:ms.length,evidence:hits.length>=2?'replicated-screen':'single-seed-screen'});
   }
  }
 }
 // Paired seeds, not causal: each policy may follow a different route and RNG path.
 for(const accuracy of ACCURACIES)for(const profile of PROFILES.filter(p=>p!=='standard'))for(const seed of seeds){
  const baselineRow=valid.find(r=>r.profile==='standard'&&r.seed===seed&&r.accuracy===accuracy);
  const other=valid.find(r=>r.profile===profile&&r.seed===seed&&r.accuracy===accuracy);
  if(!baselineRow||!other)continue;
  const bothClear=baselineRow.complete&&other.complete;
  pairs.push({seed,accuracy,profile,standardStatus:baselineRow.status,otherStatus:other.status,clearedStarDelta:other.reachedClearedStar-baselineRow.reachedClearedStar,
   clearQuestionDelta:bothClear?other.totals.questions-baselineRow.totals.questions:null,
   matchedStars:Array.from({length:12},(_,i)=>i+1).filter(s=>baselineRow.stars[s]&&other.stars[s]).map(star=>{
    const a=starMetric(baselineRow,star),b=starMetric(other,star);
    return {star,clearRateDelta:b.clearRate-a.clearRate,retentionDelta:a.retention!=null&&b.retention!=null?b.retention-a.retention:null,wipeRateDelta:b.wipeRate-a.wipeRate};
   })});
 }
 return {baseline,runner,seeds,expected:expected.size,received:cells.size,valid:valid.length,missing,invalid,readyForReview:valid.length===expected.size,
  cohorts,stars,flags,pairs,rawCoverage:valid.map(r=>({seed:r.seed,profile:r.profile,accuracy:r.accuracy,...(raw.get(id(r.seed,r.profile,r.accuracy))??{available:false,errors:['raw artifacts not supplied']})})),notes:['Capped observations are not losses or clears. Invalid cells are excluded from gameplay metrics.','Seed-level medians; repeated trips/battles are dependent. Two seeds are a screen, not statistical confirmation.','Later entrants are selected survivors. No causal or numerical tuning decision is automatic.','AP spending and weapon-star updates require complete matching raw trip traces; missing or negative AP reconciliation is unknown.','One-star shortfall is not a gear-gap multiplier. Two-star share is a pre-equip/settlement proxy; level split is descriptive, not a causal experiment.']};
}
export function renderReport(r){
 const out=['# STEP3 diagnostic screening','',`Pinned checkout: ${r.baseline}; runner: ${r.runner}`,`Received ${r.received}/${r.expected}; valid ${r.valid}; missing ${r.missing.length}; invalid ${r.invalid.length}.`,r.readyForReview?'All expected cells have valid observations; caps remain censored.':'**Incomplete evidence: do not tune from this report.**','','| Profile | Accuracy | Valid / expected | MAP20 clears | Capped | ★12 reached | Clear questions median (n) |','|---|---:|---:|---:|---:|---:|---:|'];
 for(const c of r.cohorts)out.push(`| ${c.profile} | ${percent(c.accuracy)} | ${c.valid}/${c.expected} | ${c.map20Clears} | ${c.censored} | ${c.reach12} | ${number(c.clearQuestions.median)} (${c.clearQuestions.n}) |`);
 out.push('','## Diagnostic flags (not balance changes)','','| Profile | Accuracy | Star | Signal | Seeds | Confidence |','|---|---:|---:|---|---|---|');
 for(const f of r.flags)out.push(`| ${f.profile} | ${percent(f.accuracy)} | ${f.star} | ${f.rule} | ${f.seeds.join(', ')} | ${f.evidence} |`);
 if(!r.flags.length)out.push('| — | — | — | no observed flags | — | — |');
 out.push('','## Caveats',...r.notes.map(n=>'- '+n),'','Detailed cohort-star/role/resource and paired-seed data: diagnostics.json; compact table: by-star.csv.');
 return out.join('\n')+'\n';
}
export function writeReport(report,out){
 fs.mkdirSync(out,{recursive:false});
 fs.writeFileSync(path.join(out,'diagnostics.json'),JSON.stringify(report,null,2)+'\n');
 fs.writeFileSync(path.join(out,'report.md'),renderReport(report));
 const keys=['trips','battleWinRate','clearRate','wipeRate','returnRate','normalWinRate','bossWinRate','questions','firstClearQuestions','retention','entryWeaponCoverage','entryWeaponPenaltyShare','goldDelta','goldPerTrip','awardedAp','spentEffects','impliedApSpend','weaponStarUpgrades','belowGearLevelWipeRate','atGearLevelWipeRate','weaponPenaltyTripRate'];
 const headers=['profile','accuracy','star','expected','valid','attempted','cleared',...keys.flatMap(k=>[k+'_median',k+'_n'])];
 const csv=[headers.join(','),...report.stars.map(s=>[s.profile,s.accuracy,s.star,s.expected,s.valid,s.attempted,s.cleared,...keys.flatMap(k=>[s.metrics[k].median??'',s.metrics[k].n])].join(','))];
 fs.writeFileSync(path.join(out,'by-star.csv'),csv.join('\n')+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,out,...args]=process.argv.slice(2);
 assert(input&&out&&(args.length===0||args.length===2&&args[0]==='--trace-dir'),'Usage: node analyze.mjs aggregate.json NEW_OUTPUT_DIR [--trace-dir DOWNLOADED_ARTIFACTS]');
 const data=JSON.parse(fs.readFileSync(input,'utf8'));
 const raw=args.length===2?loadRawArtifacts(data,args[1]):new Map();
 writeReport(analyze(data,{raw}),out);
}
