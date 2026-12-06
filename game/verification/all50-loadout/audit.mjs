import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData } from '../../../sim/balance.mjs';
import { availableJobs, changeJob, jobSkills, learnBlock, learnSkill, skillMaxLevel, upgradeSkillBlock, upgradeSkill } from '../../js/growth.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
const data=loadData({worldLayout:'map5'});
const jobs=data.jobs.filter(j=>j.skillsReady);
const counts=jobs.map(j=>{
 const list=jobSkills(data,j.id);
 const starter=list.filter(s=>!s.isFinal&&!(s.effect.prerequisites?.length)&&s.apToLearn<=10).map(s=>s.id);
 const missing=list.flatMap(s=>(s.effect.prerequisites??[]).flatMap(p=>{
  const parent=data.skills.get(p.id);
  return parent?.job===j.id&&Number.isInteger(p.level)&&p.level>=1&&p.level<=skillMaxLevel(parent)?[]:[{skill:s.id,prerequisite:p}];
 }));
 const done=new Set(),active=new Set();
 function visit(s){
  if(done.has(s.id))return;
  assert.ok(!active.has(s.id),`Prerequisite cycle ${j.id} ${s.id}`);
  active.add(s.id);
  for(const p of s.effect.prerequisites??[])if(data.skills.has(p.id))visit(data.skills.get(p.id));
  active.delete(s.id);done.add(s.id);
 }
 for(const s of list){
  visit(s);const costs=[s.apToLearn,s.mp,s.cost,...(s.effect.levels??[]).flatMap(x=>[x.ap,x.mp]).filter(n=>n!=null)];
  assert.ok(costs.every(x=>Number.isFinite(x)&&x>=0),s.id);
 }
 const requirements=data.jobUnlocks.get(j.id);
 const game=createNewGame(data,defaultPartySpecs(data));
 game.unlockedJobs=[j.id];
 const member=game.party[0];
 if(member.job!==j.id)changeJob(data,game,0,j.id);
 member.ap=999999;
 for(let pass=0;pass<list.length;pass++){
  const before=member.learned.length;
  for(const s of list)if(!learnBlock(data,member,s))learnSkill(data,member,s.id);
  for(const s of list)while(!upgradeSkillBlock(data,member,s))upgradeSkill(data,member,s.id);
  if(member.learned.length===before)break;
 }
 const cannotLearn=list.flatMap(s=>!member.learned.includes(s.id)?[{id:s.id,reason:learnBlock(data,member,s)}]:[]);
 return {id:j.id,name:j.name,availability:requirements?.method??j.tier,temple:requirements?.temple_level,
   weapon:j.startWeapon,active:list.filter(s=>s.kind!=='passive'&&!s.isFinal).length,
   passive:list.filter(s=>s.kind==='passive').length,ultimate:list.filter(s=>s.isFinal).length,
   levels:list.reduce((a,s)=>a+skillMaxLevel(s),0),starter,missing,cannotLearn};
});
assert.equal(counts.length,50);

const result={jobs:jobs.length,skills:data.skills.size,levels:counts.reduce((s,x)=>s+x.levels,0),
  unlearnable:counts.reduce((n,c)=>n+c.cannotLearn.length,0), invalidPrerequisiteEntries:counts.reduce((n,c)=>n+c.missing.length,0),
  roleless:counts.filter(x=>!x.starter.length),availableByTemple:[1,2,3,4,5,6,7].map(temple=>[temple,availableJobs(data,{facilities:{temple}}).length]),
  standardSkills:counts.reduce((t,x)=>t+x.active,0),passives:counts.reduce((t,x)=>t+x.passive,0),ultimates:counts.reduce((t,x)=>t+x.ultimate,0),
  individual:counts};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
const {individual,...header}=result; console.log(header);
