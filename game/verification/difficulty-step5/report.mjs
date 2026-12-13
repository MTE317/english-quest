import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TARGET = {
  lower: {
    normal: [.90,.95,.99,.995,.999], elite: [.50,.70,.90,.98,.99],
    midboss: [.25,.50,.80,.95,.99], boss: [.05,.15,.50,.85,.98],
    bounty: [.03,.10,.35,.70,.95],
  },
  upper: {
    normal: [.70,.90,.98,.995,.999], elite: [.30,.55,.80,.95,.99],
    midboss: [.10,.30,.60,.85,.98], boss: [.01,.10,.30,.70,.95],
    bounty: [.005,.05,.20,.50,.90],
  },
};
const CLASSES = { normal:'normal', ordinary:'normal', regular:'normal', common:'normal', elite:'elite', strong:'elite', midboss:'midboss', midBoss:'midboss', 'mid-boss':'midboss', miniboss:'midboss', miniBoss:'midboss', boss:'boss', bounty:'bounty', wanted:'bounty' };
const finite = v => typeof v === 'number' && Number.isFinite(v);
const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
const median = xs => {
  if (!xs.length) return null;
  const sorted = xs.toSorted((a,b)=>a-b), i = Math.floor(xs.length/2);
  return sorted.length%2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
};
export const target = (star,stage,role) => TARGET[star<=3?'lower':'upper'][role]?.[Number(stage[1])] ?? null;
export function wilson(wins, n, z=1.959963984540054) {
  if (!n) return [null,null];
  const p=wins/n, z2=z*z, d=1+z2/n, c=(p+z2/(2*n))/d;
  const s=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/d;
  return [wins===0?0:Math.max(0,c-s),wins===n?1:Math.min(1,c+s)];
}
const percent = (v,share) => finite(v)?v/100:finite(share)?share:null;
const share = (value, scale) => finite(value)&&finite(scale)&&scale>0?value/scale:null;
const count = v => finite(v) ? v : Array.isArray(v) ? v.length :
  v && typeof v==='object' && Object.values(v).every(finite) ? Object.values(v).reduce((a,b)=>a+b,0) : null;
const finiteLabel = (v, tag) => {
  if (!finite(v) || v<0) throw new Error(`invalid ${tag}: ${v}`);
  return v;
};
function bool(v, tag) {
  if (v===true || v===false) return v;
  if (v===null || v===undefined) return null;
  throw new Error(`invalid ${tag}: ${v}`);
}
const winModes = new Set(['win','victory','clear','cleared','completed','completion','success']);
const stopModes = new Set(['timeout','invalid','incomplete','unsupported','error','unresolved']);
const lossModes = new Set(['loss','defeat','wipe','wiped','escape','retreat','return','returned','flee','abandon','partial']);
const returns = new Set(['return','returned','retreat','escape','flee']);
export function normalize(r) {
  const star=Number(r.star??r.rank), rawStage=r.stage??r.tier;
  const stage=String(rawStage).startsWith('S')?String(rawStage):`S${rawStage}`;
  const rawMode=r.mode??r.type;
  const mode=rawMode==='single'?'battle':rawMode==='trip'?'expedition':rawMode;
  const role=CLASSES[r.enemyClass??r.role??r.kind];
  const siteId=r.siteId??r.dungeonId??r.site;
  const p=r.accuracy===1 ? 100 : r.accuracy>0 && r.accuracy<1 ? r.accuracy*100 : r.accuracy;
  const diary=bool(r.diary??r.studyDiary??false,'diary');
  const outcome=(r.outcome??r.result??(typeof r.win==='boolean'?(r.win?'win':'loss'):null))?.toLowerCase();
  if (!(star>=1&&star<=7&&Number.isInteger(star)) || !/^S[0-4]$/.test(stage) ||
      !['battle','expedition'].includes(mode) || !siteId || (mode==='battle'&&!role) ||
      !finite(p) || p<0 || p>100 || !outcome || ![winModes,stopModes,lossModes].some(s=>s.has(outcome))) {
    throw new Error(`invalid trial coordinates or outcome: ${JSON.stringify({star,stage,mode,role,siteId,p,outcome})}`);
  }
  const party=r.partyId??r.stateId??r.partySeed;
  if (party==null || r.seed==null) throw new Error('actual party identity and RNG seed required');
  const enemyIds=Array.isArray(r.enemyIds)?r.enemyIds.map(String).toSorted().join('|'):String(r.enemyIds??r.encounterId??'');
  const cleared=stopModes.has(outcome)?null:mode==='expedition'?(bool(r.traversed??r.cleared,'traversed')??winModes.has(outcome)):winModes.has(outcome);
  const bossPresent=bool(r.bossPresent,'bossPresent');
  const midbossPresent=bool(r.midbossPresent,'midbossPresent');
  const bossWon=bossPresent===false?null:bool(r.bossWon??r.bossKilled,'bossWon');
  const bossReached=bossPresent===false?null:bool(r.bossReached,'bossReached')??(bossWon===true?true:null);
  const midbossWon=midbossPresent===false?null:bool(r.midbossWon,'midbossWon');
  const midbossReached=midbossPresent===false?null:bool(r.midbossReached,'midbossReached')??(midbossWon===true?true:null);
  const siteReached=bool(r.siteReached,'siteReached');
  if (bossWon===true && bossReached===false) throw new Error('boss win without reach');
  const metrics={
    rounds:r.rounds, questions:r.questions,
    hpSpent:r.hpSpent??r.hpDamage, mpSpent:r.mpSpent??r.mpUsed,
    itemsUsed:count(r.itemsUsed??r.itemUses), alchemyUsed:count(r.alchemyUsed??r.alchemyUses),
    knockouts:count(r.knockouts??r.deaths),
    initialDamagePct:percent(r.initialDamagePct,r.openingDamageShare),
    hpRemainingPct:percent(r.hpRemainingPct,share(r.hpAfter,r.hpMax)),
    mpRemainingPct:percent(r.mpRemainingPct,share(r.mpAfter,r.mpMax)),
    endingKnockouts:r.endingKnockouts, battles:r.battles, targetBattles:r.targetBattles,
    bossEntryHp:r.bossEntryHp, bossEntryMp:r.bossEntryMp,
    guards:r.guards, blocked:r.blocked, enemyActions:r.enemyActions,
    incapacitations:r.incapacitations??r.disabledActions,
    statusApplications:r.statusApplications,
    weaknessHits:r.weaknessHits, resistedHits:r.resistedHits,
  };
  for (const [k,v] of Object.entries(metrics)) if (v!=null) finiteLabel(v,k);
  return {
    star,stage,mode,role:role??'route',siteId:String(siteId),accuracy:p,diary,
    profile:String(r.profile??'unrecorded'),composition:String(r.composition??'unrecorded'),
    season:String(r.season??'unrecorded'),party:String(party),pairId:String(r.pairId??r.partySeed??party),seed:String(r.seed),enemyIds,outcome,
    encounterId:String(r.encounterId??r.formationId??enemyIds),
    route:String(r.route??'unrecorded'),
    countermeasure:String(r.countermeasure??'unrecorded'),
    sampleSource:String(r.sampleSource??r.provenance??'unrecorded'),
    cleared,bossReached,bossWon,bossPresent,midbossPresent,midbossReached,midbossWon,siteReached,
    siteName:r.siteName??null,
    wiped:bool(r.wiped,'wiped')??(['wipe','wiped'].includes(outcome)||(mode==='expedition'&&['loss','defeat'].includes(outcome))),
    returned:bool(r.returned,'returned')??returns.has(outcome),
    metrics,
  };
}
const metricKeys=['rounds','questions','hpSpent','mpSpent','itemsUsed','alchemyUsed','knockouts','initialDamagePct','hpRemainingPct','mpRemainingPct','endingKnockouts','battles','targetBattles','bossEntryHp','bossEntryMp','guards','blocked','enemyActions','incapacitations','statusApplications','weaknessHits','resistedHits'];
const dimensions=['mode','star','stage','siteId','role','accuracy','diary','profile','composition','season','route','countermeasure','sampleSource'];
const pooled=new Set(['composition','season','route','countermeasure']);
function dimensionsFor(r, scope) {
  const out=Object.fromEntries(dimensions.map(k=>[k,scope==='subgroup'||!pooled.has(k)?r[k]:'pooled']));
  if (scope==='site') out.siteId=r.siteId;
  if (scope==='star') out.siteId='all';
  if (scope==='formation') out.encounterId=r.encounterId;
  return out;
}
function rng() {
  let s=2166136261;
  return n=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return Math.floor(s*n/4294967296);};
}
// Resample independent party identities, retaining each observed party's full set of battle replicates.
// This describes sensitivity across sampled party states; it does not turn those selected states
// into a random representative sample of all players or combine repeated waves as independent parties.
function clusterInterval(parties, n) {
  if (parties.size<3||n<30) return [null,null];
  const repeats=Math.min(1000,Math.max(200,Math.floor(100000/parties.size)));
  const xs=[...parties.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v);
  const roll=rng(), samples=[];
  for (let i=0;i<repeats;i++) {
    let w=0,n=0;
    for(let j=0;j<xs.length;j++){const a=xs[roll(xs.length)];w+=a.w;n+=a.n;}
    samples.push(w/n);
  }
  samples.sort((a,b)=>a-b);
  return [samples[Math.floor(.025*repeats)],samples[Math.ceil(.975*repeats)-1]];
}
const needN = p => Math.max(200,Math.ceil(5/Math.min(p,1-p)-1e-9));
function summarize(key, rs, scope) {
  const rows=rs.filter(r=>r.cleared!==null), omitted=rs.length-rows.length;
  const wins=rows.filter(r=>r.cleared).length, n=rows.length, p=n?wins/n:null;
  const expected=key.mode==='battle'?target(key.star,key.stage,key.role):null;
  const [lo,hi]=wilson(wins,n);
  const parties=new Set(), sources=new Map();
  for (const r of rows) {
    parties.add(r.party);
    const v=sources.get(r.pairId)??{n:0,w:0};
    v.n++;v.w+=Number(r.cleared);sources.set(r.pairId,v);
  }
  const [clusterLow,clusterHigh]=clusterInterval(sources,n);
  // Both sources of uncertainty have to agree before labelling a directional discrepancy.
  const low=clusterLow==null?lo:Math.min(lo,clusterLow),high=clusterHigh==null?hi:Math.max(hi,clusterHigh);
  const result={
    scope,...key,siteName:scope==='star'?null:rs.find(r=>r.siteName)?.siteName??null,enemyIdSets:scope==='formation'?[...new Set(rs.map(r=>r.enemyIds).filter(Boolean))].sort():undefined,trialCount:rs.length,n,wins,omitted,rate:p,expected,
    deltaPp:p==null||expected==null?null:100*(p-expected),
    wilson95Low:lo,wilson95High:hi,partyBootstrap95Low:clusterLow,partyBootstrap95High:clusterHigh,
    partyStateCount:parties.size,partySourceCount:sources.size,
    screeningTrialCount:expected==null?null:needN(expected),
    evidence: !n?'unmeasured':expected==null?'descriptive':omitted?'incomplete':
      n<needN(expected)||sources.size<3?'provisional':'screened',
    flags:[],
  };
  const reached=rows.filter(r=>r.bossReached===true);
  const attemptedReport=rows.filter(r=>r.bossReached!==null);
  const bossOutcome=reached.filter(r=>r.bossWon!==null);
  if(key.mode==='expedition'){
    const wipes=rows.filter(r=>r.wiped).length, returned=rows.filter(r=>r.returned).length;
    Object.assign(result,{wipeCount:wipes,wipeRate:n?wipes/n:null,returnCount:returned,returnRate:n?returned/n:null,
      bossReachKnown:attemptedReport.length,bossReached:reached.length,
      bossReachRate:attemptedReport.length?reached.length/attemptedReport.length:null,
      bossOutcomeKnown:bossOutcome.length,bossWins:bossOutcome.filter(r=>r.bossWon).length,
      bossWinGivenReach:bossOutcome.length?bossOutcome.filter(r=>r.bossWon).length/bossOutcome.length:null});
    for(const tag of ['site','midboss']){
      const known=rows.filter(r=>r[tag+'Reached']!==null);
      const arrived=known.filter(r=>r[tag+'Reached']===true);
      const completed=arrived.filter(r=>r[tag+'Won']!==null);
      result[tag+'ReachKnown']=known.length;
      result[tag+'Reached']=arrived.length;
      result[tag+'ReachRate']=known.length?arrived.length/known.length:null;
      if(tag==='midboss'){
        result.midbossOutcomeKnown=completed.length;
        result.midbossWins=completed.filter(r=>r.midbossWon===true).length;
        result.midbossWinGivenReach=completed.length?result.midbossWins/completed.length:null;
      }
    }
    if(n>=30 && wLower(n-wins,n)>.25 && result.wipeRate>=.25) result.flags.push('expedition_attrition');
  }
  for(const k of metricKeys){
    const vals=rows.map(r=>r.metrics[k]).filter(finite);
    result[`${k}Observed`]=vals.length;
    result[`${k}Mean`]=mean(vals);
    result[`${k}Median`]=median(vals);
  }
  result.roundsMedianOnWins=median(rows.filter(r=>r.cleared).map(r=>r.metrics.rounds).filter(finite));
  result.initialDamageHighRate=mean(rows.map(r=>r.metrics.initialDamagePct).filter(finite).map(x=>Number(x>=.4)));
  if(expected!=null&&p!=null){
    const tolerance=expected>=.95||expected<=.05?Math.min(.05,Math.min(expected,1-expected)/2):.05;
    if(result.evidence==='screened'&&high<expected-tolerance) result.flags.push('too_strong');
    if(result.evidence==='screened'&&low>expected+tolerance) result.flags.push('too_weak');
    if(result.evidence==='screened'&&Math.abs(p-expected)<=tolerance&&key.role==='normal'&&result.roundsMedianOnWins>3)
      result.flags.push('win_rate_close_but_normal_battle_long');
    if(result.evidence!=='screened'&&Math.abs(p-expected)>.05) result.flags.push('large_gap_unconfirmed');
  }
  if(result.initialDamagePctObserved>=30 && result.initialDamageHighRate>=.30) result.flags.push('first_round_damage_probe');
  if(result.incapacitationsObserved>=30 && result.incapacitationsMean>=1) result.flags.push('status_countermeasure_probe');
  if(result.resistedHitsObserved>=30 && result.resistedHitsMean>=1) result.flags.push('attribute_countermeasure_probe');
  return result;
}
const wLower=(wins,n)=>wilson(wins,n)[0];
const ADJUST={
  too_strong:'HP/DEF/RES, or STR/MAG/SPD after checking attrition and first round',
  too_weak:'HP/DEF/RES or STR/MAG; hold tactics, resistance and rewards fixed',
  win_rate_close_but_normal_battle_long:'HP/DEF/RES; do not raise damage simply to shorten the battle',
  first_round_damage_probe:'STR/MAG/SPD; split action order, targeting and actual damage',
  status_countermeasure_probe:'STR/MAG/SPD only after checking reachable mitigation; do not alter statuses in STEP5',
  attribute_countermeasure_probe:'DEF/RES only after testing reachable elemental counters; do not alter affinities in STEP5',
  expedition_attrition:'Compare encounter duration and net HP/MP; separate opening damage and route supply',
  composition_gap:'Compare reachable builds and scripts before blaming monster stats',
  large_gap_unconfirmed:'Increase independent party states/seeds; do not tune from this flag',
};
function makeComparisons(rows,grouped) {
  const groups=new Map();
  for(const row of rows.filter(x=>x.mode==='battle'&&x.scope==='subgroup'&&x.n>=30&&x.partySourceCount>=3&&x.omitted===0&&x.composition!=='unrecorded')){
    const key=[row.star,row.stage,row.siteId,row.role,row.accuracy,row.diary,row.profile,row.season,row.route,row.countermeasure,row.sampleSource].join('\t');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  const contrasts=[];
  for(const gs of groups.values()){
    const ranked=gs.toSorted((a,b)=>a.rate-b.rate);
    if(ranked.length<2)continue;
    const a=ranked[0],b=ranked.at(-1), disparity=b.rate-a.rate;
    const observations=r=>grouped.get(JSON.stringify(['subgroup',Object.fromEntries(dimensions.map(k=>[k,r[k]]))]))?.rs??[];
    const keyFor=r=>JSON.stringify([r.pairId,r.seed,r.encounterId]);
    const aRuns=new Map(observations(a).filter(r=>r.cleared!==null).map(r=>[keyFor(r),r]));
    let matched=0,parallelWins=0,reverseWins=0;
    const matchedParties=new Set();
    for(const r of observations(b)){
      const p=aRuns.get(keyFor(r));
      if(!p||r.cleared===null)continue;
      matched++;matchedParties.add(r.pairId);
      if(r.cleared&&!p.cleared)parallelWins++;
      if(!r.cleared&&p.cleared)reverseWins++;
    }
    const pairedDelta=matched?(parallelWins-reverseWins)/matched:null;
    const robust=disparity>=.25&&matched>=30&&matchedParties.size>=3&&pairedDelta>=.25&&
      Math.max(a.wilson95High,a.partyBootstrap95High)<Math.min(b.wilson95Low,b.partyBootstrap95Low);
    contrasts.push({
      star:a.star,stage:a.stage,siteId:a.siteId,role:a.role,accuracy:a.accuracy,diary:a.diary,profile:a.profile,
      season:a.season,route:a.route,countermeasure:a.countermeasure,sampleSource:a.sampleSource,
      weakComposition:a.composition,strongComposition:b.composition,
      weakRate:a.rate,strongRate:b.rate,deltaPp:100*disparity,weakN:a.n,strongN:b.n,
      matchedTrials:matched,matchedPartySources:matchedParties.size,
      betterOnly:parallelWins,worseOnly:reverseWins,pairedDeltaPp:pairedDelta==null?null:100*pairedDelta,
      flag:robust?'composition_gap':'descriptive',
    });
  }
  return contrasts;
}
export function aggregate(raw,{coverage=[]}={}) {
  const rows=raw.map(normalize);
  const parts=new Map(), duplicates=new Set();
  function add(scope,coords,r) {
    const id=JSON.stringify([scope,coords]);
    if(!parts.has(id))parts.set(id,{scope,coords,rs:[]});
    if(r)parts.get(id).rs.push(r);
  }
  for(const r of rows){
    const stamp=JSON.stringify([dimensionsFor(r,'subgroup'),r.party,r.seed,r.encounterId,r.sampleSource]);
    if(duplicates.has(stamp)) throw new Error(`duplicate trial: ${stamp}`);
    duplicates.add(stamp);
    for(const scope of ['star','site','subgroup'])add(scope,dimensionsFor(r,scope),r);
    if(r.mode==='battle' && r.encounterId)add('formation',dimensionsFor(r,'formation'),r);
  }
  // Coverage is an explicit table of attempted/planned coordinates, not inferred from observed data.
  // Manifest entries identify scopes of interest and may include missing formations or impossible snapshots.
  const covIndex=new Map(), covDimensions=['star','stage','mode','siteId','role'];
  const fallbackDims=['star','stage','siteId','mode','profile','role','party'];
  const fallbackIndex=new Map();
  const coverageKey=r=>JSON.stringify(covDimensions.map(k=>r[k]));
  for(const r of rows){
    const key=coverageKey(r);
    if(!covIndex.has(key))covIndex.set(key,[]);
    covIndex.get(key).push(r);
    if(coverage.length)for(const k of fallbackDims){
      const singleKey=JSON.stringify([k,r[k]]);
      if(!fallbackIndex.has(singleKey))fallbackIndex.set(singleKey,[]);
      fallbackIndex.get(singleKey).push(r);
    }
  }
  const cov=coverage.map(c=>{
    const coords={...c,role:CLASSES[c.role??c.enemyClass]??c.role??(c.mode==='expedition'?'route':undefined),
      party:c.partyId==null?null:String(c.partyId)};
    const source=covDimensions.every(k=>coords[k]!=null)?(covIndex.get(coverageKey(coords))??[]):
      fallbackDims.reduce((shortest,k)=>{
        if(coords[k]==null)return shortest;
        const candidate=fallbackIndex.get(JSON.stringify([k,coords[k]]))??[];
        return candidate.length<shortest.length?candidate:shortest;
      },rows);
    const measured=source.filter(r=>dimensions.every(k=>coords[k]==null||r[k]===coords[k])&&
      (c.encounterId==null||r.encounterId===String(c.encounterId))&&
      (c.partyId==null||r.party===String(c.partyId))&&
      (c.partySeed==null||r.pairId===String(c.partySeed)));
    const valid=measured.filter(r=>r.cleared!==null).length;
    return {...c,role:coords.role,recorded:measured.length,valid,
      status:!valid?'not_measured':c.n!=null&&valid<c.n?'partial':'measured'};
  });
  const summary=[...parts.values()].map(({scope,coords,rs})=>summarize(coords,rs,scope));
  const contrasts=makeComparisons(summary,parts);
  const priority=summary.filter(x=>x.scope==='site'||x.scope==='formation').flatMap(x=>x.flags.map(flag=>({
    scope:x.scope,star:x.star,stage:x.stage,siteId:x.siteId,role:x.role,
    encounterId:x.encounterId,profile:x.profile,accuracy:x.accuracy,diary:x.diary,
    sampleSource:x.sampleSource,flag,observedRate:x.rate,target:x.expected,deltaPp:x.deltaPp,
    sample:x.n,partyStates:x.partyStateCount,partySources:x.partySourceCount,assessment:x.evidence,nextCheck:ADJUST[flag],
  })));
  for(const x of contrasts.filter(r=>r.flag==='composition_gap'))priority.push({...x,scope:'subgroup',nextCheck:ADJUST[x.flag]});
  return { summary,priority,contrasts,coverage:cov,total:rows.length };
}
const quote = v => {
  if(v==null)return '';
  const str=typeof v==='object'?JSON.stringify(v):String(v);
  return /[",\n\r]/.test(str)?`"${str.replaceAll('"','""')}"`:str;
};
const csv = (rows, fallback=[]) => {
  const headers=[...new Set([...fallback,...rows.flatMap(r=>Object.keys(r))])];
  return headers.map(quote).join(',')+'\n'+rows.map(r=>headers.map(k=>quote(r[k])).join(',')).join('\n')+(rows.length?'\n':'');
};
const parse = input => {
  const s=input.trim();
  if(!s)return [];
  if(s.startsWith('['))return JSON.parse(s);
  try{
    const parsed=JSON.parse(s);
    if(Array.isArray(parsed.trials))return parsed.trials;
    if(Array.isArray(parsed.rows))return parsed.rows;
    return [parsed];
  }catch{return s.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));}
};
async function main(args){
  const paths=[];let out='step5-report',coverage=[];
  for(let i=0;i<args.length;i++){
    if(args[i]==='--out')out=args[++i];
    else if(args[i]==='--coverage')coverage=coverage.concat(parse(await fs.readFile(args[++i],'utf8')));
    else paths.push(args[i]);
  }
  if(!paths.length||!out)throw new Error('usage: node report.mjs INPUT [...INPUT] [--coverage PLAN.json] --out DIR');
  const raw=(await Promise.all(paths.map(async path=>parse(await fs.readFile(path,'utf8'))))).flat();
  if(!raw.length)throw new Error('empty trial corpus');
  const result=aggregate(raw,{coverage});
  await fs.mkdir(out,{recursive:true});
  await Promise.all([
    fs.writeFile(join(out,'battles.csv'),csv(result.summary.filter(r=>r.mode==='battle'))),
    fs.writeFile(join(out,'expeditions.csv'),csv(result.summary.filter(r=>r.mode==='expedition'))),
    fs.writeFile(join(out,'priority.csv'),csv(result.priority,['scope','star','stage','siteId','role','flag','nextCheck'])),
    fs.writeFile(join(out,'compositions.csv'),csv(result.contrasts,['star','stage','siteId','role','weakComposition','strongComposition','deltaPp','flag'])),
    fs.writeFile(join(out,'coverage.csv'),csv(result.coverage,['star','stage','siteId','role','recorded','valid','status'])),
  ]);
  console.log(JSON.stringify({trials:result.total,summary:result.summary.length,priority:result.priority.length,contrasts:result.contrasts.length,coverage:result.coverage.length}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
