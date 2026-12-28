// Public loader only. This is an isolated progression-contract fixture, not an earned campaign.
import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {availableJobs,jobSkills,capacity,changeJob,jobChangeFee,learnBlock,learnSkill,learnedSkillLevel,upgradeSkillBlock,upgradeSkill,skillMaxLevel,effectiveSkill,equipBlock,equipSkill,usedCapacity} from '../../js/growth.js';
const d=await loadLiveData();
const base=createNewGame(d,defaultPartySpecs(d));
const rows=[],jobs=[],errors=[];
const err=(id,detail)=>errors.push({id,detail});
for(const job of d.jobs){
 const g=structuredClone(base),m=g.party[0];
 const isInitiallyAvailable=availableJobs(d,g).some(j=>j.id===job.id);
 const fee=jobChangeFee(d,m,job.id);
 g.unlockedJobs=d.jobs.map(j=>j.id); // only isolated fixture; no claims about arena victory
 for(const slot in m.equip)m.equip[slot]=null;
 if(m.job!==job.id)changeJob(d,g,0,job.id);
 m.ap=1000000;m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
 const list=jobSkills(d,job.id,m), budget=m.ap;
 // All prerequisite and upgrade APIs; no direct injection of learned skills.
 for(let pass=0;pass<=list.length;pass++){
   let progress=false;
   for(const s of list){
     if(!learnBlock(d,m,s)){learnSkill(d,m,s.id);progress=true;}
     while(!upgradeSkillBlock(d,m,s)){upgradeSkill(d,m,s.id);progress=true;}
   }
   if(!progress)break;
 }
 const cap=capacity(d,m);
 const jobRows=[];
 for(const s of list){
   const lv=learnedSkillLevel(m,s),max=skillMaxLevel(s),levels=[];
   for(let i=1;i<=max;i++){
     const eff=effectiveSkill(d,m,s,{level:i});
     levels.push({lv:i,ap:i===1?s.apToLearn:s.effect?.levels?.[i-2]?.ap,mp:eff.mp,cost:eff.cost,m:eff.effect?.m??null,kind:eff.kind,effectKeys:Object.keys(eff.effect??{}).sort()});
   }
   m.loadout={actions:[],passives:[],ultimate:[]};
   const reason=equipBlock(d,m,s);
   if(!reason)equipSkill(d,m,s.id);
   const used=usedCapacity(d,m);
   if(lv!==max)err(s.id,`learned ${lv}/${max}: ${learnBlock(d,m,s)}`);
   if(reason)err(s.id,`single-slot equip: ${reason}`);
   if(used.actions>cap.actions||used.passives>cap.passives)err(s.id,'capacity exceeded');
   if(levels.some(l=>[l.ap,l.mp,l.cost].some(v=>!Number.isFinite(v)||v<0)))err(s.id,'nonfinite or negative AP/MP/capacity');
   const row={id:s.id,job:job.id,kind:s.isFinal?'ultimate':s.kind,max,learned:lv,equip:reason||'ok',learnAp:s.apToLearn,cumulativeAp:levels.reduce((n,l)=>n+l.ap,0),levels};
   rows.push(row);jobRows.push(row);
 }
 const sum=jobRows.reduce((n,r)=>n+r.cumulativeAp,0),spent=budget-m.ap;
 if(sum!==spent)err(job.id,`AP mismatch expected=${sum} actual=${spent}`);
 jobs.push({id:job.id,tier:job.tier,isInitiallyAvailable,fee,skills:list.length,capacity:cap,levelEntries:jobRows.reduce((n,r)=>n+r.max,0),learnAp:jobRows.reduce((n,r)=>n+r.learnAp,0),maxAp:sum,actualSpent:spent,reachable:jobRows.filter(r=>r.learned===r.max).length,individuallyEquippable:jobRows.filter(r=>r.equip==='ok').length});
}
const summary={baseline:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),published:{jobs:d.jobs.length,skills:d.skills.size,materials:d.materials.size,monsters:d.monsters.size,gear:d.equipment.size,initialJobs:availableJobs(d,base).length},fixture:{jobCount:jobs.length,skillCount:rows.length,passives:rows.filter(r=>r.kind==='passive').length,ultimate:rows.filter(r=>r.kind==='ultimate').length,levelEntries:rows.reduce((n,r)=>n+r.max,0),reachable:jobs.reduce((n,r)=>n+r.reachable,0),individuallyEquippable:jobs.reduce((n,r)=>n+r.individuallyEquippable,0),maxAp:jobs.reduce((n,r)=>n+r.maxAp,0)},errors,jobs,rows};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({...summary,rows:undefined,jobs:undefined},null,2));
