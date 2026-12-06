// 比較元は measure.mjs の全出力。CIで巨大な明細を保持せず、比較可能な数値だけCSVにする。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
const [before,after,prefix]=process.argv.slice(2);
if(!before||!after||!prefix)throw new Error('usage: node compare.mjs before.json after.json prefix');
const load=path=>JSON.parse(readFileSync(path,'utf8'));
const a=load(before), b=load(after);
assert.equal(a.layout,b.layout);
assert.deepEqual(a.timing,b.timing);
assert.deepEqual(a.standardKit,b.standardKit);
assert.deepEqual(a.seasons,b.seasons);
assert.deepEqual(a.accuracies,b.accuracies);
for(const key of ['samples','tries','trainingCount','equipShields','optionalBountyPolicy']) assert.equal(a[key],b[key],key);
assert.equal(a.partyPreset??'default',b.partyPreset??'default','partyPreset');
assert.equal(a.economyPolicy??'baseline',b.economyPolicy??'baseline','economyPolicy');
assert.equal(a.trainingPolicy??'highest',b.trainingPolicy??'highest','trainingPolicy');
assert.equal(a.extraSectorRuns??0,b.extraSectorRuns??0,'extraSectorRuns');
assert.equal(a.sectorPriority??'equipment',b.sectorPriority??'equipment','sectorPriority');
assert.deepEqual(a.legal.map(({season,accuracy,seed,policy})=>({season,accuracy,seed,policy})),
  b.legal.map(({season,accuracy,seed,policy})=>({season,accuracy,seed,policy})));
assert.deepEqual(a.aggregate.map(n=>n.key),b.aggregate.map(n=>n.key));
const n=v=>Number.isFinite(v)?Math.round(v*100)/100:'';
const csv=v=>'"'+String(v??'').replaceAll('"','""')+'"';
function file(suffix,header,rows){
 writeFileSync(prefix+'-'+suffix+'.csv','\uFEFF'+[header,...rows].map(row=>row.map(csv).join(',')).join('\n')+'\n');
}
const ct=[];
for(const [label,run] of [['before',a],['after',b]])for(const r of run.legalTotals){
 const x=r.battle,t=r.timeIncludingTownAndTraining;
 const detail=run.legal.find(y=>y.seed===r.seed&&y.accuracy===r.accuracy);
 const blocked=detail.runs.filter(y=>y.status==='defeated').map(y=>y.reason??y.target).join('|');
 const first=detail.runs.find(y=>y.target==='19'&&y.status==='clear');
 const firstValstorm=detail.runs.find(y=>y.target==='11'&&y.status==='clear');
 ct.push([label,r.season,r.accuracy,r.seed,r.reached,r.cleared,blocked,n(r.minutes),x.questions,n(x.meanClearHpRemaining),
  n(x.meanClearMpRemaining),r.netGold,n(t?.netGoldPerMinute),n(t?.xpPerMemberPerMinute),n(t?.apPerMemberPerMinute),
  n(t?.carriedMaterialsPerMinute),r.expenses.items??0,r.expenses.revive??0,r.expenses.inn??0,r.expenses.craft??0,r.crafts,
  first?.before?.gold??'',first?.before?.level?.[0]??'',first?first.battles.reduce((j,f)=>j+f.questions,0):'',
  firstValstorm?.before?.level?.[0]??'',firstValstorm?firstValstorm.battles.filter(f=>f.key==='11').reduce((j,f)=>j+f.questions,0):'',
  x.matGross.enchant_powder??0,Object.entries(x.matGross).filter(([id])=>/^enhancement_stone_[1-5]$/.test(id)).reduce((j,[,v])=>j+v,0),
  r.training?.reduce((j,f)=>j+(f.stones??0),0)??0,r.training?.reduce((j,f)=>j+(f.powder??0),0)??0]);
}
file('legal',['case','season','accuracy','seed','nodesReached','nodesCleared','defeatedAt','estimatedMinutes',
 'battleQuestions','clearRemainingHP','clearRemainingMP','netG','netGPerMinute','EXPPerMemberPerMinute','APPerMemberPerMinute',
 'retainedRawMaterialsPerMinute','spentItems','spentRevive','spentInn','spentCraft','craftCount','map3FirstG',
 'map3FirstLevel','map3FirstQuestions','map2ValstormPartyLv','map2ValstormNodeQuestions',
 'powderFromFights','stonesFromFights','stonesFromTraining','powderFromTraining'],ct);
if((a.economyPolicy??'baseline')==='build'){
 const compact=(values)=>JSON.stringify(Object.fromEntries(Object.entries(values??{}).sort()));
 const workshop=[['before',a],['after',b]].flatMap(([label,run])=>run.legalTotals.map(r=>[
  label,run.partyPreset,r.season,r.accuracy,r.seed,r.cleared,r.netGold,r.expenses.enhance??0,
  r.expenses.enchant??0,r.expenses.brew??0,r.expenses.alchemyFacility??0,compact(r.spendCounts),
  compact(r.houseMaterials),compact(r.refusals),
 ]));
 file('workshop',['case','party','season','accuracy','seed','cleared','netG','spentEnhance','spentEnchant','spentBrew','spentAlchemyFacility','actions','workshopMaterialDelta','declined'],workshop);
}
const st=[];
for(const [label,run] of [['before',a],['after',b]]) for(const g of run.aggregate)for(const s of g.standardized??[]) {
 const r=s.rewards,p=r.perMinute;
 st.push([label,g.region,g.key,g.star,g.optional,s.accuracy,r.samples,r.clears,n(r.meanClearQuestions),
  n(r.meanClearMinutes),n(r.meanClearHpRemaining),n(r.meanClearMpRemaining),n(p?.netGold),n(p?.xpPerMember),
  n(p?.apPerMember),n(p?.retainedMaterials),n(p?.powder),n(p?.stones)]);
}
file('comparable',['case','region','node','star','optional','accuracy','samples','clears','meanClearQuestions','estimatedClearMinutes',
 'clearRemainingHP','clearRemainingMP','netGPerMinute','EXPPerMemberPerMinute','APPerMemberPerMinute','retainedMaterialsPerMinute',
 'powderPerMinute','stonesPerMinute'],st);
