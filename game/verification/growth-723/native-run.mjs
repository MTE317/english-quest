// Instrumented public campaign. All edits occur in uniquely named QA modules.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile,writeFile,unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { arms } from '../enemy-concepts-step2/natural-policy.mjs';
import { arms as survivabilityArms } from './survivability.mjs';
const [arm='current',profile='standard',start='1',count='1',cap='300',rate='80']=process.argv.slice(2);
assert(arms.includes(arm)&&['beginner','standard','expert'].includes(profile));
assert([start,count,cap].every(x=>/^[1-9]\d*$/.test(x))&&['65','80','95'].includes(rate));
const key='.eq683-'+randomUUID()+'.mjs';
const mk=name=>{const original=new URL('../'+name,import.meta.url);return [original,new URL(key,original)];};
const files={
 twelve:mk('difficulty-step12/run.mjs'), eight:mk('difficulty-step8/run.mjs'), seven:mk('difficulty-step7/campaign-run.mjs'),
 four:mk('economy-step4/run.mjs'), base:mk('difficulty-design/campaign-play.mjs'),
 growth:mk('growth-step1/sim-policy.mjs')
};
const file=kind=>'../'+files[kind][1].pathname.split('/').slice(-2).join('/');
let src={};
for(const [k,[original]] of Object.entries(files))src[k]=await readFile(original,'utf8');
function once(kind,from,to){
 const text=src[kind];
 assert.equal(text.split(from).length,2,'unexpected seam in '+kind+': '+from.slice(0,140));
 src[kind]=text.replace(from,to);
}
once('twelve',"const step7=new URL('../difficulty-step7/campaign-run.mjs',dir);",'const step7=new URL('+JSON.stringify(file('seven'))+',dir);');
once('twelve','step7Policy(withStones(baseData,process.env.EQ12_ARM),null,','step7Policy(studyData(withStones(baseData,process.env.EQ12_ARM),process.env.EQ683_ARM),null,');
once('twelve',"const step8=new URL('../difficulty-step8/run.mjs',dir);",'const step8=new URL('+JSON.stringify(file('eight'))+',dir);');
once('seven',"'../economy-step4/run.mjs'",JSON.stringify(file('four')));
once('four',"'../difficulty-design/campaign-play.mjs'",JSON.stringify(file('base')));
once('base',"'../growth-step1/sim-policy.mjs'",JSON.stringify(file('growth')));
once('growth',"import { goldJobUnlockFee, unlockJob } from '../../js/temple.js';\n","");
once('growth',"import { availableAlchemyRecipes, brew, canBrew, canCraft, craft }", "import { availableAlchemyRecipes, brew, canBrew }");
once('growth',"      const fee=opened?0:goldJobUnlockFee(data,id);","      const fee=opened?0:null;");
once('growth',"        if(!opened) {unlockJob(data,game,id);count('jobUnlock');}\n","");
const craftStart="  if(data.balance?.loot_refresh?.active!==true){";
const craftEnd="  if(profile==='expert'&&game.gold>=1000){";
const growthBody=src.growth;
const startAt=growthBody.indexOf(craftStart), endAt=growthBody.indexOf(craftEnd,startAt);
assert(startAt>=0&&endAt>startAt);
once('growth',growthBody.slice(startAt,endAt),'');
const jobStart="  if(opts.jobs&&!a.firstUnlock&&a.trips>=1&&g.gold>=4500){";
const jobEnd="  if(opts.profile){\n   develop(data,g,opts.profile,a.trips,a.policy);";
const baseBody=src.base;
const jobA=baseBody.indexOf(jobStart),jobB=baseBody.indexOf(jobEnd,jobA);
assert(jobA>=0&&jobB>jobA);
once('base',baseBody.slice(jobA,jobB),'');
once('base',"import { goldJobCandidates, goldJobUnlockFee, unlockJob } from '../../js/temple.js';",'');
once('base','const wanted=data.ranks.find(r=>r.id===g.rank)?.facilityCap??1;','const wanted=1; // production enhanceQuote decides availability, not retired rank');
src.base="import {studyData,arenaSample,snapshot} from '../enemy-concepts-step2/natural-policy.mjs';\n"+src.base;
if (process.env.EQ_GROWTH_BASELINE==='723') {
 const policy=process.env.EQ_GROWTH_POLICY??'standard';
 assert(['fast','standard','collector','normal-only','tactical'].includes(policy));
 if(policy==='fast'){
   once('base',"'map2_sluice_ruins','map2_white_quarry','map3_wave_shore'", "'map2_sluice_ruins','map3_wave_shore'");
 }
 if(policy==='collector'){
   once('base',"'map3_seabreeze_cliffs','map4_ash_foothills','map5_transport'", "'map3_seabreeze_cliffs','map3_ocean_palace','map4_ash_foothills','map4_thundercrest','map5_transport'");
   once('base',"'map5_corrosion_lab','map5_sector_zero']:goalIds", "'map5_corrosion_lab','map5_central_elevator','map5_sector_zero']:goalIds");
 }
 if(policy==='normal-only'){
   once('base','    setPending(b,action,question??{wordId});',
    "    action={type:'attack',target:b.enemies.findIndex(e=>e.hp>0)};\n    setPending(b,action,question??{wordId});");
 }
}
once('base',' const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();',' a.eq683={arm:process.env.EQ683_ARM,arena:[],arrival:{},initial:snapshot(data,s.game)};\n const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();');
if (process.env.EQ_GROWTH_SURVIVABILITY) {
 assert(survivabilityArms.includes(process.env.EQ_GROWTH_SURVIVABILITY));
 assert.equal(process.env.EQ_GROWTH_BASELINE,'723');
 once('twelve','studyData(withStones(baseData,process.env.EQ12_ARM),process.env.EQ683_ARM)',
  'survivabilityData(studyData(withStones(baseData,process.env.EQ12_ARM),process.env.EQ683_ARM),process.env.EQ_GROWTH_SURVIVABILITY)');
 src.base="import {survivabilityData} from '../growth-723/survivability.mjs';\n"+src.base;
 once('four',"'--trace-entry','--progress'", "'--trace-entry','--progress','--star-entry-snapshots=1,2,3,4,5,6,7'");
 once('base','a.eq683={arm:process.env.EQ683_ARM,', 'a.eq683={arm:process.env.EQ683_ARM,survivability:process.env.EQ_GROWTH_SURVIVABILITY,');
}
if(process.env.EQ_GROWTH_STAGES==='1'){
 assert.equal(process.env.EQ_GROWTH_BASELINE,'723');
 once('seven',"import assert from 'node:assert/strict';","import assert from 'node:assert/strict';\nimport { growthStageEdits } from '../growth-723/stages.mjs';");
 once('seven',' anchor\n].join'," ...growthStageEdits(),\n anchor\n].join");
 once('eight',"rate,'0','balanced',policy.alchemy","rate,'0',process.env.EQ5_COMPOSITION??'balanced',policy.alchemy");
}
assert(!(process.env.EQ_GROWTH_RESOURCE && process.env.EQ_GROWTH_SURVIVABILITY), 'choose one controlled campaign arm');
const resourceArm=process.env.EQ_GROWTH_RESOURCE??'control';
assert(['control','feather','salvage','spend-ap'].includes(resourceArm));
if(process.env.EQ_GROWTH_RESOURCE){
 assert.equal(process.env.EQ_GROWTH_BASELINE,'723');
 once('base','a.eq683={arm:process.env.EQ683_ARM,','a.eq683={arm:process.env.EQ683_ARM,resource:process.env.EQ_GROWTH_RESOURCE,');
 if(resourceArm==='feather') once('four',"'--trace-entry','--progress'","'--trace-entry','--progress','--step2-gear-flow=prepared-feather'");
 if(resourceArm==='spend-ap') once('seven',"diary==='1'?'diary':focusSite?'optional':'main'","diary==='1'?'diary':focusSite?'optional':'multi'");
}
if(process.env.EQ_GROWTH_TEMPO_751==='1'){
 assert.equal(process.env.EQ_GROWTH_BASELINE,'723');
 assert(!process.env.EQ_GROWTH_SURVIVABILITY&&!process.env.EQ_GROWTH_RESOURCE,'keep other balance candidates disabled');
 src.base="import {dropRefreshRole} from '../../js/drop-refresh.js';\n"+src.base;
 const seam='   const node=byId.get(r.dungeonId), star=node.rank;';
 once('base',seam,seam+`
   if(star===1&&['map1_grassland','map1_field','map1_well'].includes(node.id)&&b.enemies.every(e=>dropRefreshRole(data,e)==='normal')){
    a.tempoFights=(a.tempoFights??0)+1;
    for(const enemy of b.enemies){assert.equal(enemy.hp,enemy.maxHp);enemy.hp=enemy.maxHp=Math.max(1,Math.round(enemy.maxHp*.88));}
   }`);
}
if(process.env.EQ_GROWTH_LATE_FOCUS==='1'){
 assert.equal(process.env.EQ_GROWTH_STAGES,'1');
 assert(!process.env.EQ_GROWTH_RESOURCE&&!process.env.EQ_GROWTH_SURVIVABILITY&&!process.env.EQ_GROWTH_TEMPO_751,'keep other balance candidates disabled');
 assert(['6','7'].includes(process.env.EQ5_FOCUS_STAR));
 once('four',"'--trace-entry','--progress'", "'--trace-entry','--progress','--step2-gear-flow=prepared-feather'");
 // Extra *paid* departures only after an actual clear, and only in the
 // supplemental ★7 run. First-clear data stay distinct from these repeats.
 once('base',"  if(currentGoal==null){a.halt=branchAudit?'branch goals cleared':'all bosses defeated';break;}",  "  if(currentGoal==null&&process.env.EQ5_FOCUS_STAR==='7'&&\n     g.cleared[routeGoals.at(-1)]&&(a.focusReplays??0)<4&&plan(g,routeGoals.at(-1))){\n   currentGoal=routeGoals.at(-1); a.focusReplays=(a.focusReplays??0)+1;\n  }\n  if(currentGoal==null){a.halt=branchAudit?'branch goals cleared':'all bosses defeated';break;}");
}

once('base',' function town() {\n  const g=s.game;',' function town() {\n  arenaSample(data,s,a,{lex,studyStore,profile:opts.profile,rate:opts.rate,seed});\n  const g=s.game;');
once('base','   const node=byId.get(r.dungeonId), star=node.rank;','   const node=byId.get(r.dungeonId), star=node.rank;\n   a.eq683.arrival[star]??=snapshot(data,s.game);');
once('base',' return a;\n}'," a.eq683.final=snapshot(data,s.game);\n assert(!a.policy?.crafted&&!a.policy?.jobUnlock,'legacy craft or job purchase occurred');\n return a;\n}");
try {
 for(const [k,[,path]] of Object.entries(files))await writeFile(path,src[k],{flag:'wx'});
 const child=spawn(process.execPath,[fileURLToPath(files.twelve[1]),resourceArm==='salvage'?'B':'A',profile,start,count,cap,rate],
  {stdio:'inherit',env:{...process.env,EQ683_ARM:arm}});
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
 assert.equal(code,0,'public natural campaign failed');
} finally {for(const [,[,path]] of Object.entries(files))await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e;});}
