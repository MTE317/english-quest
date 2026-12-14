// Two published formations and legal controlled gear; not a progression claim.
// Re-uses all50's native action selection, measuring the cost of setup in short
// battles, longer boss battles, one lower-★ kit, and one paid inheritance.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const [context,kit='current',inherited='none',seed='715989',trials='6']=process.argv.slice(2);
assert(['group','boss'].includes(context));
assert(['current','lower'].includes(kit));
assert(['none','bard'].includes(inherited));
assert(/^[1-9]\d{0,8}$/.test(seed) && /^[1-9]\d?$/.test(trials));
const path=new URL('../job-role-audit/measure.mjs',import.meta.url),dest=new URL('.step13-priority-'+randomUUID()+'.mjs',path);
let s=await readFile(path,'utf8');
function replace(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,b);}
const origin=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
replace("assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v2');","assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v3');");
replace("const contexts=[{id:'group',node:'map5_ancient_city_heart',floor:1,level:28,star:5,ap:280},{id:'boss',node:'map5_ancient_city_heart',floor:3,level:28,star:5,ap:280}];",
 "const contexts=[{id:'group',node:'map4_ash_foothills',floor:1,level:16,star:4,ap:210},{id:'boss',node:'map5_central_elevator',floor:4,level:30,star:6,ap:300}];");
replace('const poolAt=pool(5),minted=new Map();','const poolAt=pool(flags.get("context")==="group"?'+(kit==='lower'?3:4)+':'+(kit==='lower'?5:6)+'),minted=new Map();');
replace('seedBase=198416','seedBase='+seed);
s="import {horizonAllowance} from '../../js/horizon-skill-refresh.js';\n"+s;
replace("createBattle(data,game,{enemies,seed:seed+951,canFlee:false,firstBattle:true})",
 "createBattle(data,game,{enemies,seed:seed+951,canFlee:false,firstBattle:true,horizonMpBudget:horizonAllowance(data,game)})");
replace("if(cfg.id==='boss')assert(enemies.some(e=>e.monsterId==='map5_core_vertig'&&e.skillProfile.skills.some(s=>s.id==='map5_core_vertig_basic')),'expected current boss actions');",
 "if(cfg.id==='boss')assert(enemies.some(e=>e.boss),'expected published boss actions');");
replace("flags.has('signature')&&i===slot&&familiarJob.has(m.job)&&boss&&","flags.has('signature')&&i===slot&&familiarJob.has(m.job)&&");
if(inherited==='bard'){
 replace("  if(m.job!==j)changeJob(data,g,i,j);\n  m.lv=cfg.level;m.ap=cfg.ap;\n  outfit(g,m,cfg);skillsFor(m,i);",
 `  m.lv=cfg.level;m.ap=cfg.ap;
  if(i===slot){
    if(m.job!=='bard')changeJob(data,g,i,'bard');
    const skill=data.skills.get('V2-bard-A01');
    if(!learnBlock(data,m,skill))learnSkill(data,m,skill.id);
    if(m.job!==j)changeJob(data,g,i,j);
    if(!equipBlock(data,m,skill))equipSkill(data,m,skill.id);
  }else if(m.job!==j)changeJob(data,g,i,j);
  outfit(g,m,cfg);skillsFor(m,i);`);
 replace("  if(signature)chosen=",
 `  const inherited= b.round===1&&i===slot&&os.find(o=>o.skill.id==='V2-bard-A01');
  if(inherited)chosen={type:'skill',skillId:inherited.skill.id,target:i};
  else if(signature)chosen=`);
}
replace('report={profile,','report={runtime:'+JSON.stringify(origin)+',kit:'+JSON.stringify(kit)+',inheritance:'+JSON.stringify(inherited)+',scope:"controlled native combat, no earned progression claim",profile,');
try {
 await writeFile(dest,s,{flag:'wx'});
 const child=spawn(process.execPath,[fileURLToPath(dest),'--profile=released','--context='+context,'--seeds='+trials,
  '--jobs=puppeteer,machinist,dark_knight,merchant,cook,archaeologist','--signature'],{stdio:'inherit'});
 const status=await new Promise((yes,no)=>{child.once('close',yes);child.once('error',no);});
 assert.equal(status,0);
}finally{await unlink(dest).catch(e=>{if(e.code!=='ENOENT')throw e;});}
