import assert from 'node:assert/strict';
import {createReadStream,writeFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {availableJobs,changeJob,jobWeightPlan,jobSkills,learnBlock,learnSkill,equipSkill,equipBlock,upgradeSkill,upgradeSkillBlock,memberMods} from '../../js/growth.js';
import {unlockJob,goldJobCandidates} from '../../js/temple.js';
import {canEquip,gearDef,equipFromStorage} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {standalone} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
const [path,out,limit='2']=process.argv.slice(2); assert(path&&out&&Number(limit)>0);
const config={
 physical:[[0,3],['samurai','berserker','monk','warrior','hunter'],['attack','fixed_damage','self_buff']],
 magic:[[0,3],['elementalist','spellblade','black_mage','witch','onmyoji'],['attack','fixed_damage','delayed']],
 defense:[[0,3],['paladin','gladiator','knight','warrior_monk','bard'],['self_buff','ally_buff','party_buff','heal','passive']],
 speed:[[0,3],['ninja','assassin','thief','hunter','dancer','monk'],['attack','self_buff','passive']],
 status:[[0,3],['hexer','ninja','witch','thief','hunter'],['status','debuff','attack']],
 tactics:[[0,3],['strategist','dancer','bard','onmyoji','white_mage'],['party_buff','ally_buff','mp_give','debuff']],
 sustain:[[0,3],['apothecary','saint','white_mage','druid','bard'],['heal','heal_all','cure','cure_all','mp_give','passive']],
 economy:[[0,3],['merchant','archaeologist','cook','hunter','thief'],['passive','party_buff','attack']],
};
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin);
const offers=new Set(goldJobCandidates(data).map(j=>j.id));
const keepKinds=new Set(['weapon','head','body','arm']);
const fail=(conditions,label)=>{conditions[label]=(conditions[label]??0)+1;};
function weaponFor(g,m,j){
 return [m.equip.weapon,...g.storage.gear].filter(x=>x&&gearDef(data,x).slot==='weapon'
   &&gearDef(data,x).kind===j.startWeapon&&canEquip(data,m,'weapon',x).ok)
   .sort((a,b)=>gearDef(data,b).star-gearDef(data,a).star||b.enh-a.enh||a.uid-b.uid)[0];
}
function prepare(save,theme){
 let g=structuredClone(save.game);g.gold=save.goldSpendable;
 const [slots,choices,kinds]=config[theme], conditions={},changes=[];
 for(const i of slots){
  for(const id of choices){
   const j=data.jobsById.get(id);
   assert(j,'unknown job '+id);
   if(g.party[i].job===id)continue;
   const trial=structuredClone(g);
   try{
    if(!availableJobs(data,trial).some(x=>x.id===id)){
     if(!offers.has(id)){fail(conditions,'locked-or-unoffered');continue;}
     unlockJob(data,trial,id);
    }
    const plan=jobWeightPlan(data,trial.party[i],id);
    changeJob(data,trial,i,id,{removeUids:plan?.removed.map(x=>x.uid)??[]});
   }catch(e){fail(conditions,'native gate:'+e.message);continue;}
   if(trial.gold<600){fail(conditions,'reserve-one-ether');continue;}
   const m=trial.party[i],w=weaponFor(trial,m,j);
   if(!w){fail(conditions,'no owned weapon:'+j.startWeapon);continue;}
   if(m.equip.weapon?.uid!==w.uid)equipFromStorage(data,trial,m,'weapon',w.uid);
   for(const slot of keepKinds){
    if(m.equip[slot])continue;
    const gear=trial.storage.gear.filter(x=>gearDef(data,x).slot===slot&&canEquip(data,m,slot,x).ok)
     .sort((a,b)=>gearDef(data,b).star-gearDef(data,a).star||b.enh-a.enh||a.uid-b.uid)[0];
    if(gear)equipFromStorage(data,trial,m,slot,gear.uid);
   }
   const learnedBefore=new Set(m.learned),ap=m.ap;
   m.loadout={...m.loadout,actions:[],passives:[],ultimate:null};
   const shortlist=jobSkills(data,j.id,m).filter(s=>!s.isFinal&&(kinds.includes(s.kind)||s.kind==='passive'))
    .sort((a,b)=>Number(!kinds.includes(a.kind))-Number(!kinds.includes(b.kind))||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
   for(const s of shortlist){
    if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
    if(!equipBlock(data,m,s))equipSkill(data,m,s.id);
   }
   if(!m.loadout.actions.length){
    for(const s of jobSkills(data,j.id,m).filter(s=>s.kind==='attack'&&!s.isFinal).sort((a,b)=>a.apToLearn-b.apToLearn)){
     if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
     if(!equipBlock(data,m,s)){equipSkill(data,m,s.id);break;}
    }
   }
   if(!m.loadout.actions.length){fail(conditions,'no affordable effective active');continue;}
   const chosen=data.skills.get(m.loadout.actions[0]);
   if(chosen&&!upgradeSkillBlock(data,m,chosen))upgradeSkill(data,m,chosen.id);
   assert(equipmentWeight(data,m)?.ok);
   changes.push({slot:i,from:g.party[i].job,to:id,paidGold:g.gold-trial.gold,paidAp:ap-m.ap,
     weapon:[w.id,w.uid],learned:m.learned.filter(x=>!learnedBefore.has(x)),loadout:m.loadout});
   g=trial;break;
  }
 }
 return {game:g,changes,conditions};
}
const rows=[],coverage=[],count=new Map(),cached=new Map(),seeded=new Set();
const lines=createInterface({input:createReadStream(path).pipe(createGunzip())});
for await(const l of lines){
 const p=JSON.parse(l);
 if(p.diary||p.profile==='beginner'||p.stage==='S0'||![2,4,5,7].includes(p.star)||!p.game.party.every(m=>equipmentWeight(data,m)?.ok))continue;
 const node=data.worldRoutes.nodes.find(n=>n.id===p.siteId&&n.rank===p.star&&!n.pending);
 if(!node)continue;
 if(!cached.has(node.id))cached.set(node.id,formations(data,node,1,0));
 const f=cached.get(node.id);
 const cases=['normal','boss'].filter(r=>f[r][0]);
 for(const theme of Object.keys(config)){
  const key=theme+'|'+p.star, stateKey=key+'|'+p.profile+'|'+p.partySeed;
  if((count.get(key)??0)>=Number(limit)||seeded.has(stateKey))continue;
  const plan=prepare(p,theme);
  // Native dungeon rewards use the highest survival-dependent member modifier.
  // All-surviving potential only; reported separately from any battle outcome.
  const potential=g=>Object.fromEntries(['drop','gold'].map(key=>[key,Math.max(0,...g.party.map(m=>memberMods(data,m)[key]??0))]));
  if(!plan.changes.length){coverage.push({star:p.star,stage:p.stage,theme,partySeed:p.partySeed,reason:plan.conditions});continue;}
  if(!cases.length)continue;
  const obs=r=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','knockouts','incapacitations','guards'].map(k=>[k,r[k]]));
  for(const role of cases){
   for(let i=0;i<2;i++){
    const seed=seedFor('earned-themes',node.id,p.partySeed,role,i);
    const a=standalone(data,p,node,f[role][0],role,seed,80);
    const b=standalone(data,{...p,game:plan.game},node,f[role][0],role,seed,80);
    assert.deepEqual(a.enemyIds,b.enemyIds);
    rows.push({star:p.star,stage:p.stage,theme,partySeed:p.partySeed,source:p.source.campaignCommit,site:p.siteId,role,seed,
     foes:a.enemyIds,changes:plan.changes,base:obs(a),candidate:obs(b),potentialBase:potential(p.game),potentialCandidate:potential(plan.game)});
   }
  }
  seeded.add(stateKey);count.set(key,(count.get(key)??0)+1);
 }
}
const runtime=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert(rows.length);
writeFileSync(out,JSON.stringify({runtime,rows,coverage},null,2)+'\n'); console.log({runtime,pairs:rows.length,unavailable:coverage.length});
