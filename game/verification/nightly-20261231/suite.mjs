// Verification-only unified entry point: no production values changed.
// Use a fresh output directory per scenario. Battle output is synthetic legal
// fixture evidence; campaign output is earned natural progression.
import assert from 'node:assert/strict';
import {CARRY_PROFILES} from '../star13-readiness/carry-profiles.mjs';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const cli=process.argv.slice(2),mode=cli.shift();
function argumentMap(args){
 const out={};
 while(args.length){const key=args.shift();assert(key?.startsWith('--')&&!Object.hasOwn(out,key),'duplicate/invalid flag '+key);const val=args.shift();assert(val!==undefined&&!val.startsWith('--'),'missing value '+key);out[key]=val;}
 return out;
}
function ints(x,min,max){const n=Number(x);assert(Number.isSafeInteger(n)&&n>=min&&n<=max,'invalid integer '+x);return n;}
function accuracy(x){const n=Number(x);assert(Number.isFinite(n)&&n>0&&n<=1,'invalid accuracy '+x);return n;}
function list(x,parse){const r=x.split(',').map(parse);assert(new Set(r).size===r.length,'duplicate list entry');return r;}
function enums(x,values){assert(values.includes(x),'invalid option '+x);return x;}
const opt=argumentMap(cli);
assert(['battle','campaign'].includes(mode),'use battle or campaign; see README');
const allowed=mode==='battle'?['--out','--stars','--runs','--seed','--accuracy','--mode','--quality','--stones','--supplies','--carry-profile','--jobs','--scope','--coverage','--level-offset','--memo']:['--out','--trips','--seed','--accuracy','--profile','--effects','--bounty','--resume','--max-battles','--route-cap','--carry-profile'];
assert(Object.keys(opt).every(x=>allowed.includes(x)),'unknown option');
assert(opt['--out'],'--out requires a dedicated output directory');
const out=resolve(opt['--out']),manifestPath=join(out,'manifest.json'),raw=join(out,'raw.jsonl'),log=join(out,'diagnostics.log');
const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const production=['data','game/js','sim','game/verification/difficulty-design','game/verification/step8-natural'];
assert.equal(execFileSync('git',['status','--porcelain','--',...production],{cwd:root,encoding:'utf8'}).trim(),'','source engine/shared dependency modified');
const fingerprint=Object.fromEntries(production.map(path=>[path,execFileSync('git',['rev-parse','HEAD:'+path],{cwd:root,encoding:'utf8'}).trim()]));
const deps=['game/verification/nightly-20261231/suite.mjs','game/verification/step2-simulation/replay-combat.mjs','game/verification/step2-simulation/policy.mjs','game/verification/phase-bf/native-comparison.mjs','game/verification/phase-bf/gear-comparison.mjs','game/verification/phase-bf/party-comparison.mjs','game/verification/magic-b7/campaign.mjs','game/verification/magic-b7/public-campaign-policy.mjs','game/verification/star13-readiness/carry-profiles.mjs','game/verification/star13-readiness/encounter-coverage.mjs','game/verification/champion-arena/memoize.mjs'];
const runnerHashes=Object.fromEntries(deps.map(path=>[path,createHash('sha256').update(readFileSync(join(root,path))).digest('hex')]));
const carryProfile=opt['--carry-profile']??null;
if(carryProfile)assert(Object.hasOwn(CARRY_PROFILES,carryProfile)&&!opt['--supplies'],'invalid/conflicting carry profile');
const seed=opt['--seed']??'20261231-night',resume=opt['--resume']==='yes';
let cmd, env, config;
if(mode==='battle'){
 const stars=list(opt['--stars']??'1,2,3,4,5,6,7,8,9,10,11,12',v=>ints(v,1,12));
 const runs=ints(opt['--runs']??'1',1,1000),acc=list(opt['--accuracy']??'.8',accuracy),arm=enums(opt['--mode']??'matched',['matched','roles','gear','jobs','parties','pressure']);
 const quality=opt['--quality']===undefined?null:ints(opt['--quality'],0,3);
 const stones=enums(opt['--stones']??'default',['default','none','standard']),scope=enums(opt['--scope']??'representative',['all','representative']);
 const supplies=opt['--supplies']===undefined?null:JSON.parse(opt['--supplies']);
 if(supplies!==null)assert(typeof supplies==='object'&&!Array.isArray(supplies));
 const jobs=opt['--jobs']??null;
 if(jobs)assert(arm==='parties'&&jobs.split(',').length===6,'--jobs needs parties and six IDs');
 assert(scope!=='all'||arm==='matched','all-site mode is supported by matched arm');
 const coverage=opt['--coverage']?enums(opt['--coverage'],['screen','all','rare']):null;
 const memo=opt['--memo']?enums(opt['--memo'],['yes','no'])==='yes':false;
 const levelOffset=opt['--level-offset']===undefined?null:ints(opt['--level-offset'],-9,0);
 if(coverage)assert(stars.every(s=>s<=3)&&scope==='all'&&arm==='matched','coverage requires ★1–3 matched all-site mode');
 if(levelOffset!==null)assert(arm==='matched');
 config={carryProfile,stars,runs,accuracy:acc,arm,quality,stones,supplies,jobs,scope,seed,coverage,memo,levelOffset};
 cmd=[...(memo?['--import','./game/verification/champion-arena/memoize.mjs']:[]),'game/verification/phase-bf/native-comparison.mjs',...stars.map(String)];
 env={DRAWS:String(runs),ACCURACIES:acc.join(','),MODE:arm,SEED_SALT:seed,STONES:stones,REPRESENTATIVE:scope==='representative'?'1':'0',ROLE_SITES:'2',OUT:raw,KITS:join(out,'kits.jsonl'),FIXTURE_OUTPUT:join(out,'fixtures.jsonl'),...(quality===null?{}:{QUALITY:String(quality)}),...(supplies===null?{}:{SUPPLIES_JSON:JSON.stringify(supplies)}),...(jobs?{PARTY_JOBS:jobs}:{}),...(coverage?{ENCOUNTER_COVERAGE:coverage}:{}),...(memo?{MEMO:'1'}:{}),...(levelOffset!==null?{LEVEL_OFFSET:String(levelOffset)}:{})};
}else{
 const trips=ints(opt['--trips']??'220',1,100000),acc=accuracy(opt['--accuracy']??'.8');
 const profile=enums(opt['--profile']??'standard',['beginner','standard','advanced','completionist']);
 const effects=enums(opt['--effects']??'none',['none','standard','loot-search']);
 const bounty=enums(opt['--bounty']??'safe',['skip','all','safe']);
 const maxBattles=ints(opt['--max-battles']??'10000',1,1000000),routeCap=ints(opt['--route-cap']??'12',1,12);
 config={carryProfile,trips,accuracy:acc,profile,effects,bounty,maxBattles,routeCap,seed};
 cmd=['game/verification/magic-b7/campaign.mjs',String(acc),seed];
 env={PUBLIC_CAMPAIGN:'1',FIXED_RELEASE:'1',NEW_MAGIC:'1',BASE_SHA:sha,PROFILE:profile,MAX_TRIPS:String(trips),MAX_BATTLES:String(maxBattles),ROUTE_CAP:String(routeCap),STOP_TARGET:'map20-main',FOCUS:'none',EFFECTS:effects,BOUNTY_POLICY:bounty,CHECKPOINT:join(out,'checkpoint.json')};
}
// Do not inherit any old simulation knobs implicitly.
const childEnv={PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C.UTF-8',TZ:'UTC',...(carryProfile?{CARRY_PROFILE:carryProfile}:{}),...env};
const manifest={version:1,mode,kind:mode==='battle'?'synthetic_legal_fixed_kit':'earned_natural_campaign',gitCommit:sha,fingerprint,runnerHashes,node:process.version,config};
if(resume){
 assert(mode==='campaign','battle resume should start a new output directory or replay frozen cases');
 const previous=JSON.parse(readFileSync(manifestPath,'utf8'));const old={...previous,config:{...previous.config,trips:config.trips,maxBattles:config.maxBattles}};delete old.status;delete old.exitCode;
 assert.deepEqual(old,manifest,'resume incompatible: same commit, source, policy and seed required');
 assert(config.trips>=previous.config.trips&&config.maxBattles>=previous.config.maxBattles,'resume limits must not shrink');
 const checkpoint=JSON.parse(readFileSync(env.CHECKPOINT,'utf8'));
 // Atomic checkpoint and JSONL are separate writes: never silently double
 // count or invent a missing trip after an interrupted process.
 const rows=readFileSync(raw,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
 const trips=rows.filter(r=>r.type==='trip');
 assert.equal(trips.length,checkpoint.trip,'checkpoint/raw mismatch; preserve originals and reconcile before resume');
 assert(trips.every((r,i)=>r.trip===i+1),'duplicate or missing trip');
 assert(!rows.some(r=>r.type==='blocked'),'blocked run needs diagnosis, not automatic replay');
}else{
 assert(!existsSync(out),'output directory already exists; use a new one');
 mkdirSync(out,{recursive:true});
}
const writeManifest=(status,exitCode=null)=>{writeFileSync(manifestPath+'.tmp',JSON.stringify({...manifest,status,exitCode},null,2)+'\n');renameSync(manifestPath+'.tmp',manifestPath);};
writeManifest('running');
import {openSync,closeSync} from 'node:fs';
const diag=openSync(log,resume?'a':'w'),stdout=mode==='battle'?diag:openSync(raw,resume?'a':'w');
const result=spawnSync(process.execPath,cmd,{cwd:root,env:childEnv,stdio:['ignore',stdout,diag]});
closeSync(diag);if(stdout!==diag)closeSync(stdout);
const exitCode=result.status??1;writeManifest(exitCode===0?'complete':'failed',exitCode);
if(result.error)throw result.error;
if(exitCode!==0){console.error('Simulation stopped; see '+log);process.exitCode=exitCode;}
else console.log(JSON.stringify({mode,out,gitCommit:sha,raw,manifest:manifestPath}));
