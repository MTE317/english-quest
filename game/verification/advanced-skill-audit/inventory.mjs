import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { memberCombatGeneration } from '../../js/combat-rulebook.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs, changeJob, jobChangeFee, jobSkills, learnSkill, skillMaxLevel, skillPrerequisite, upgradeSkill, effectiveSkill } from '../../js/growth.js';
import { availableAp } from '../../js/ap.js';

import { loadAuditData } from './audit-data.mjs';
const data = loadAuditData();
const jobs = data.jobs.filter(j => j.tier !== 'base' && j.skillsReady);
const prereq = s => s.effect.prerequisites ?? (skillPrerequisite(data,s) ? [{ id:skillPrerequisite(data,s).id, level:1 }] : []);
const need = (target, sk, level, chain = new Set()) => {
  assert.ok(!chain.has(sk.id), `dependency cycle: ${sk.id}`);
  assert.ok(level >= 1 && level <= skillMaxLevel(sk), `invalid level ${level}: ${sk.id}`);
  if ((target.get(sk.id) ?? 0) >= level) return;
  target.set(sk.id,level);
  for (const p of prereq(sk)) {
    const parent = data.skills.get(p.id);
    assert.equal(parent?.job,sk.job,`foreign prerequisite: ${sk.id}`);
    need(target,parent,p.level,new Set([...chain,sk.id]));
  }
};
const apPrice = (id,level) => {
  const s = data.skills.get(id);
  return s.apToLearn + (s.effect.levels ?? []).slice(0,level-1).reduce((t,l)=>t+l.ap,0);
};
const price = records => [...records].reduce((a,[id,l])=>a+apPrice(id,l),0);
const initial = () => createNewGame(data,defaultPartySpecs(data));
function fixture(job, ap) {
  const game=initial(), m=game.party[0], u=data.jobUnlocks.get(job.id);
  if(u.method==='初期') game.facilities.temple=Number(u.temple_level); else game.unlockedJobs=[job.id]; // QA only
  assert.ok(availableJobs(data,game).some(j=>j.id===job.id));
  const fee=jobChangeFee(data,m,job.id);
  game.gold+=fee; // isolate AP account from the independently measured fee
  m.ap=ap;
  changeJob(data,game,0,job.id);
  assert.equal(availableAp(data,m),ap);
  return m;
}
function acquire(m,records) {
  const learned=new Set();
  const acquireOne=(id,level) => {
    const s=data.skills.get(id);
    if(!learned.has(id)){
      for(const p of prereq(s)) acquireOne(p.id,p.level);
      try { learnSkill(data,m,id); } catch(e) { throw Error(`${id} from ${[...records.keys()].join(",")}: ${e.message}`); } learned.add(id);
    }
    for(let i=m.skillLevels?.[id]??1;i<level;i++) upgradeSkill(data,m,id);
  };
  for(const [id,l] of [...records].sort((a,b)=>Number(Boolean(data.skills.get(a[0]).isFinal))-Number(Boolean(data.skills.get(b[0]).isFinal)))) acquireOne(id,l);
}
const reports = jobs.map(job=>{
  const unlocked=data.jobUnlocks.get(job.id);
  const skills=jobSkills(data,job.id), ultimate=skills.find(s=>s.isFinal);
  const standard=skills.filter(s=>!s.isFinal&&!s.effect.optional_mastery);
  const requirement=data.basicJobRules?.ultimate?.required_skills ?? 10;
  const mandatory=new Map();need(mandatory,ultimate,1);
  const plans=standard.map(s=>{const q=new Map();need(q,s,1);return q;});
  assert.ok(standard.length<=20);
  let cheapest=Infinity,winner=null;
  for(let mask=0;mask<(1<<standard.length);mask++){
    const merged=new Map(mandatory);
    plans.forEach((p,i)=>{if(mask&(1<<i))for(const [id,l] of p)merged.set(id,Math.max(l,merged.get(id)??0));});
    if(standard.filter(s=>merged.has(s.id)).length<requirement) continue;
    const total=price(merged);if(total>=cheapest)continue;
    cheapest=total;winner=merged;
  }
  assert.ok(winner);
  const limit=fixture(job,cheapest);acquire(limit,winner);assert.equal(availableAp(data,limit),0);
  const all=new Map();for (const s of skills) need(all,s,skillMaxLevel(s));
  const maxed=fixture(job,price(all));acquire(maxed,all);assert.equal(availableAp(data,maxed),0);
  const early=fixture(job,initial().party[0].ap);
  const bySkill=skills.map(s=>{
    const stages=Array.from({length:skillMaxLevel(s)},(_,i)=>{
      const l=i+1,q=new Map(s.isFinal?winner:undefined);need(q,s,l);
      const current=effectiveSkill(data,maxed,s,{level:l,generation:1});
      const old=effectiveSkill(data,maxed,s,{level:l,generation:0});
      return {level:l,ap:price(q),mpBase:current.mp,legacyMpBase:old.mp};
    });
    return {id:s.id,name:s.name,kind:s.isFinal?'ultimate':s.kind,capacity:s.cost,prerequisites:prereq(s),stages};
  });
  return {id:job.id,name:job.name,tier:job.tier,temple:Number(unlocked.temple_level)||null,role:job.role,
    firstFee:jobChangeFee(data,initial().party[0],job.id),skills:skills.length,levels:skills.reduce((a,s)=>a+skillMaxLevel(s),0),
    active:skills.filter(s=>s.kind!=='passive'&&!s.isFinal).length,passive:skills.filter(s=>s.kind==='passive').length,
    ultimate:cheapest,maxTotalAp:price(all),from20:bySkill.filter(s=>s.stages[0].ap<=availableAp(data,early)).map(s=>s.id),bySkill};
});
const result={commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),jobCount:reports.length,
  skillCount:reports.reduce((a,r)=>a+r.skills,0),levels:reports.reduce((a,r)=>a+r.levels,0),
  initialAP:initial().party[0].ap,combatGeneration:memberCombatGeneration(data,initial().party[0]),
  runtimeWorld:data.worldRoutes.encounterRevision,reports};
assert.equal(result.jobCount,42);
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({...result,reports:undefined}));
