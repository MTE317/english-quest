import { supplyJobMaterials } from '../job-material-fixture.mjs';
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { availableJobs, capacity, changeJob, jobChangeFee, jobSkills, learnBlock } from '../../js/growth.js';
import { dropRefreshPool } from '../../js/drop-refresh.js';

const d=await loadLiveData(), fresh=createNewGame(d,defaultPartySpecs(d));
const fees=d.balance.job_change.gold_unlock;
const availability=Array.from({length:7},(_,i)=>
  new Set(dropRefreshPool(d,i+1).flatMap(x=>x.defs.filter(y=>y.slot==='weapon').map(y=>y.kind))));
const all=[];
for(const job of d.jobs){
 const g=structuredClone(fresh);
 const m=g.party[0], fee=goldJobUnlockFee(d,job.id);
 const initially=availableJobs(d,g).some(x=>x.id===job.id);
 const firstVisit=jobChangeFee(d,m,job.id);
 // Isolated test: show what the native menus unlock, not a natural paid purchase.
 g.gold=(fee??0)+firstVisit;
 if(!initially){
   unlockJob(d,g,job.id);
   assert.equal(g.gold,firstVisit);
 }
 for(const slot in m.equip)m.equip[slot]=null;
 supplyJobMaterials(d,g,0,job.id);
 if(m.job!==job.id)changeJob(d,g,0,job.id);
 m.ap=10000;
 const native=jobSkills(d,job.id,m).filter(s=>s.skillRefreshVersion);
 const available=native.filter(s=>!s.isFinal&&!learnBlock(d,m,s));
 const roleCosts=(type)=>available.filter(s=>type==='passive'?s.kind==='passive':s.kind!=='passive').map(s=>s.apToLearn);
 const initialCost=type=>roleCosts(type).length?Math.min(...roleCosts(type)):null;
 const firstWeaponStar=availability.findIndex(x=>x.has(job.startWeapon))+1||null;
 const patterns=available.filter(s=>s.kind!=='passive').flatMap(s=>s.effect.weapons??[]);
 assert.equal(native.filter(s=>s.isFinal).length,1,job.id);
 all.push({job:job.id,name:job.name,tier:job.tier,startWeapon:job.startWeapon,mainRole:job.role,initially,fee:fee??0,
  firstVisitFees:fees.first_fee,starterAvailability:initialCost('active'),passiveCost:initialCost('passive'),
  beginnerSkillWeaponKinds:[...new Set(patterns)].join('|'),firstWeaponStar,activeCapacity:capacity(d,m).actions,
  passiveCapacity:capacity(d,m).passives,masteryAP:native.reduce((n,s)=>n+s.apToLearn,0),
  maxAP:native.reduce((n,s)=>n+s.apToLearn+(s.effect.levels??[]).reduce((sum,x)=>sum+x.ap,0),0)});
}
assert.equal(all.length,50);
console.log(JSON.stringify({jobs:all,weaponKinds:Object.fromEntries([...d.equipment.values()].filter(x=>x.slot==='weapon').map(x=>[x.id,x.kind]))}));
