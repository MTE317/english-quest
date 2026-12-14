import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {availableJobs,jobSkills,skillMaxLevel,skillPrerequisite} from '../../js/growth.js';
const data=await loadLiveData(),g=createNewGame(data,defaultPartySpecs(data)),ref=g.party[0];
const rows=[],jobs=[],errors=[],global=new Set();
for(const job of data.jobs){
 const list=jobSkills(data,job.id,ref);
 const unlock=data.jobUnlocks.get(job.id);
 const completed=new Set(),walking=new Set();
 function visit(s){
  if(completed.has(s.id))return;
  if(walking.has(s.id)){errors.push({skill:s.id,error:'AP prerequisite cycle'});return;}
  walking.add(s.id);
  const deps=s.effect?.prerequisites??(skillPrerequisite(data,s)?[{id:skillPrerequisite(data,s).id,level:1}]:[]);
  for(const p of deps){
   const d=data.skills.get(p.id);
   if(!d||!list.includes(d)||!Number.isInteger(p.level)||p.level<1||p.level>skillMaxLevel(d)){
    errors.push({skill:s.id,error:'invalid prerequisite',dependency:p});continue;
   }
   visit(d);
  }
  completed.add(s.id);walking.delete(s.id);
 }
 for(const s of list){
  visit(s);
  assert(!global.has(s.id),s.id);global.add(s.id);
  const ap=[s.apToLearn,...(s.effect?.levels??[]).map(x=>x.ap)];
  const mp=[s.mp,...(s.effect?.levels??[]).map(x=>x.mp??s.mp)];
  if([...ap,...mp,s.cost].some(v=>!Number.isFinite(v)||v<0))errors.push({skill:s.id,error:'invalid cost'});
  rows.push({id:s.id,job:job.id,name:s.name,type:s.isFinal?'ultimate':s.kind==='passive'?'passive':'active',kind:s.kind,
    capacity:s.cost,ap,mp,levels:skillMaxLevel(s),condition:s.effect?.prerequisites??null,effect:s.effect});
 }
 const r=rows.filter(s=>s.job===job.id);
 jobs.push({id:job.id,name:job.name,tier:job.tier,role:job.role,startWeapon:job.startWeapon,
  unlock:unlock?.method??null,temple:unlock?.temple_level??null,active:r.filter(x=>x.type==='active').length,
  passive:r.filter(x=>x.type==='passive').length,ultimate:r.filter(x=>x.type==='ultimate').length,
  knownAtStart:availableJobs(data,g).some(x=>x.id===job.id),maxAp:r.reduce((n,s)=>n+s.ap.reduce((a,b)=>a+b,0),0)});
}
assert.equal(jobs.length,50);assert.equal(rows.length,849);
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const summary={commit,jobs:jobs.length,skills:rows.length,levels:rows.reduce((n,r)=>n+r.levels,0),
 active:rows.filter(r=>r.type==='active').length,passive:rows.filter(r=>r.type==='passive').length,
 ultimate:rows.filter(r=>r.type==='ultimate').length,errors:errors.length};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify({summary,jobs,rows,errors},null,2)+'\n');
console.log(JSON.stringify(summary));
if(errors.length)console.error(JSON.stringify(errors.slice(0,20)));
