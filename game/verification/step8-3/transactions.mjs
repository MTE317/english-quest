// STEP8-3 diagnostic: real town transactions on independent copies of completed saves.
// No resource injections or changes to original checkpoints.
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {jobMaterials} from '../../js/job-materials.js';
import {availableJobs,changeJobAndRecommend,jobSkills,learnBlock,learnSkill,learnedSkillLevel,skillMaxLevel,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {reenchantSlot,singleSlotOptions,reroll,qualityCrystalBlockReason,enhanceQuote,enhance,canBrew,brew,brewMaterials} from '../legacy-adventure-v3/workshop.js';
import {availableStones} from '../../js/workshop-materials.js';
import {JOB_ROLES} from '../../js/recommendation-roles.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
const data=await loadLiveData();
const cases=['1','0.9','0.8','none'];
const stock=g=>({gold:g.gold,powder:g.storage.materials.enchant_powder??0,mana:Object.entries(g.storage.materials).filter(([k])=>k.startsWith('mana_star_')).reduce((s,[,n])=>s+n,0),essence:Object.entries(g.storage.materials).filter(([k])=>k.startsWith('essence_v2_')).reduce((s,[,n])=>s+n,0)});
const delta=(a,b)=>Object.fromEntries(Object.entries(a).map(([k,n])=>[k,n-b[k]]));
const wants={
 fighter:['STR','DEX','CRIT','CRIT_DMG','NORMAL_DMG','WEAPON_SKILL_DMG'],guardian:['HP','DEF','RES','PHYS_CUT','MAGIC_CUT','HEAL_RECEIVED'],
 ranged:['DEX','STR','CRIT','CRIT_DMG','HIT','WEAPON_SKILL_DMG'],caster:['MAG','MP','MAGIC_DMG','RES_PIERCE','MP_SAVE','MND'],
 healer:['MND','HEAL_POWER','MP','MP_SAVE','SPD','HEAL_RECEIVED'],support:['SPD','MP','MND','PARTY_BUFF_POWER','MP_SAVE','HP'],
 control:['SPD','DEX','STATUS_RATE','MP_SAVE','MP','HIT'],hybrid:['STR','MAG','MND','MP','HEAL_POWER','WEAPON_SKILL_DMG']};
const useful=(job,id)=>wants[JOB_ROLES[job]??'fighter'].includes(id.split(':')[0]);
const costToMax=(m,s)=>{const lv=learnedSkillLevel(m,s);return (lv===0?s.apToLearn:0)+(s.effect?.levels??[]).slice(Math.max(0,lv-1)).reduce((a,x)=>a+x.ap,0)};
const skillsAll=(g,m)=>{
 let learned=0,upgraded=0,progress=true;
 const ss=jobSkills(data,m.job,m);
 while(progress){progress=false;
  for(const s of ss)if(!learnBlock(data,m,s)){learnSkill(data,m,s.id);learned++;progress=true;}
  for(const s of ss)if(!upgradeSkillBlock(data,m,s)){upgradeSkill(data,m,s.id);upgraded++;progress=true;}
 }
 return {learned,upgraded,remaining:ss.reduce((a,s)=>a+costToMax(m,s),0)};
};
const out=[];
for(const c of cases){
 const cp=JSON.parse(gunzipSync(await readFile(new URL('../step8-natural/checkpoints/adaptive-'+c+'.json.gz',import.meta.url))));
 const orig=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']).game;
 // Enchant up to 10 real attempts per weapon, then up to five numeric rerolls.
 const g=structuredClone(orig),start=stock(g),ench=[];
 for(const [i,m] of g.party.entries()){
  const gear=m.equip.weapon;if(!gear)continue;const pre=stock(g);
  let attempts=0,valueAttempts=0,roleHits=0,blocked='',key=Object.keys(gear.affixes??{}).find(k=>!useful(m.job,k)&&!singleSlotOptions(data,gear,k).reason);
  const before=Object.keys(gear.affixes??{}).filter(k=>useful(m.job,k)).length;
  if(!key)blocked='no replaceable non-role slot';
  while(key&&attempts<10){
   const q=singleSlotOptions(data,gear,key);if(q.reason||g.gold<q.gold||(g.storage.materials.enchant_powder??0)<q.powder){blocked=q.reason??'budget';break;}
   const kept=new Set(q.kept);
   reenchantSlot(data,g,gear,key,null,rngFor(seedFor('s83-enchant',c,i,attempts)));attempts++;
   key=Object.keys(gear.affixes).find(k=>!kept.has(k));
   if(useful(m.job,key)){roleHits++;break;}
  }
  const numeric=Object.keys(gear.affixes??{}).find(k=>useful(m.job,k)&&!qualityCrystalBlockReason(data,gear,k));
  const positions=[];
  if(numeric)for(let j=0;j<5;j++){
   try{reroll(data,g,gear,numeric,rngFor(seedFor('s83-value',c,i,j)));valueAttempts++;positions.push(gear.affixPositions?.[numeric]??null);}catch(e){blocked=e.message;break;}
  }
  ench.push({i,job:m.job,star:data.equipment.get(gear.id).star,attempts,valueAttempts,roleHits,before,after:Object.keys(gear.affixes??{}).filter(k=>useful(m.job,k)).length,positions,spend:delta(pre,stock(g)),blocked});
 }
 const enchant={start,end:stock(g),spend:delta(start,stock(g)),weapons:ench};
 // Real first transfers to up to 3 additional available role-related jobs (then return free).
 // Also calculate outstanding costs for all unlocked careers, independently of the spending path.
 const j=structuredClone(orig),jobStart=stock(j),jobs=[];
 for(let i=0;i<j.party.length;i++){
  const m=j.party[i],base=m.job,ap0=m.ap,role=JOB_ROLES[base],available=availableJobs(data,j);
  const allDemand=available.reduce((a,x)=>a+jobSkills(data,x.id,m).reduce((s,k)=>s+costToMax(m,k),0),0);
  const visitedDemand=available.filter(x=>m.visitedJobs.includes(x.id)).reduce((a,x)=>a+jobSkills(data,x.id,m).reduce((s,k)=>s+costToMax(m,k),0),0);
  const roleJobs=available.filter(x=>!m.visitedJobs.includes(x.id)).sort((a,b)=>Number(JOB_ROLES[b.id]===role)-Number(JOB_ROLES[a.id]===role)||a.id.localeCompare(b.id));
  const currents=skillsAll(j,m),changes=[];let blocked=0;
  for(const job of roleJobs){
    if(changes.length>=3||j.party[i].ap<=0)break;
    const cur=j.party[i],opts=jobMaterials(data,j,cur,job.id);
    const mana=opts?.mana.find(x=>x.enough),essence=opts?.essences.filter(x=>x.enough).sort((a,b)=>b.owned-a.owned)[0];
    if(opts&&(!mana||!essence)){blocked++;continue;}
    const prior=stock(j),beforeAP=cur.ap;
    try{
      changeJobAndRecommend(data,j,i,job.id,opts?{manaId:mana.id,essenceId:essence.id}:undefined);
    }catch(e){blocked++;continue;}
    const r=skillsAll(j,j.party[i]);changes.push({tier:job.tier,roleAligned:JOB_ROLES[job.id]===role,ap:beforeAP-j.party[i].ap,...r,spend:delta(prior,stock(j))});
  }
  if(j.party[i].job!==base)changeJobAndRecommend(data,j,i,base);
  jobs.push({i,role,ap0,apEnd:j.party[i].ap,allDemand,visitedDemand,current:currents,changes,blocked});
 }
 const multiJob={available:availableJobs(data,orig).length,start:jobStart,end:stock(j),spend:delta(jobStart,stock(j)),members:jobs};
 out.push({case:c,enchant,multiJob});
 console.error(c,JSON.stringify({enchant:enchant.spend,tries:ench.reduce((a,x)=>a+x.attempts,0),job:multiJob.spend,apLeft:jobs.reduce((a,x)=>a+x.apEnd,0)}));
}
console.log(JSON.stringify(out,null,2));
