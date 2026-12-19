// Inventory the actual final engine sources, including refresh/retuning and per-site overlays.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {effectiveSkill,skillMaxLevel,jobSkills} from '../../js/growth.js';
import {skillCureStatuses,curedBy} from '../../js/skill-cure-targets.js';
import {reassessEnemyProfile,statusBaseRateFor,playerAuthoredRate,statusRateCap} from '../../js/status-balance.js';
import {enemyStatusChance,makeEnemy} from '../../js/battle.js';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
const live=await loadLiveData(), pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin), ids=new Set(d.statusEffects.keys());
const version=d.skillRefresh.version;
const statusId=v=>d.statusByName.get(v)?.id??v;
const rates=[], skills=[], jobs=[], enemies=[], statuses=[], modifiers=[];
function scan(x,path,found){
 if(!x||typeof x!=='object')return;
 if(Array.isArray(x)){
  if(x.length===2&&typeof x[0]==='string'&&ids.has(statusId(x[0]))&&Number.isFinite(x[1]))found.push({id:statusId(x[0]),rate:x[1],path});
  else x.forEach((y,i)=>scan(y,path+'.'+i,found));return;
 }
 const id=statusId(x.id??x.status);
 if(ids.has(id)&&Number.isFinite(x.rate??x.statusRate))found.push({id,rate:x.rate??x.statusRate,path});
 for(const key of Object.keys(x))if(!['levels','description','source_description'].includes(key))scan(x[key],path+'.'+key,found);
}
for(const j of d.jobs){
 const m={job:j.id,skillRefreshVersion:version,combatRulesGeneration:d.combatRulebook?.activeGeneration,learned:[],equip:{}};
 const current=jobSkills(d,j.id,m);
 jobs.push({job:j.id,active:current.length,all:[...d.skills.values()].filter(s=>s.job===j.id).length});
 for(const base of [...d.skills.values()].filter(s=>s.job===j.id))for(let level=1;level<=skillMaxLevel(base);level++){
  const skill=effectiveSkill(d,m,base,{level,generation:d.combatRulebook?.activeGeneration}),found=[];
  scan(skill.effect,'effect',found);
  const relevantRules=Object.fromEntries(Object.entries(skill.effect.rules??{}).filter(([k,v])=>/status|poison|stun|fear|curse|blind|cure|paralysis|seal|charm|confusion|doom|toxic|freeze|bleed|burn|bind|garden|medicine|preven/i.test(k)));
  const relevantMods=Object.fromEntries(Object.entries(skill.effect.mods??{}).filter(([k])=>/status|poison|dot|resist|stat_rate/i.test(k)));
  const cures=skillCureStatuses(d,skill).map(s=>s.id);
  const active=current.some(s=>s.id===base.id);
  if(Object.keys(relevantRules).length||Object.keys(relevantMods).length)modifiers.push({job:j.id,id:base.id,level,active,rules:relevantRules,mods:relevantMods});
  skills.push({job:j.id,id:base.id,level,active,kind:base.kind,cures,sources:found.length});
  for(const f of found){
   const rate=playerAuthoredRate(f.id,f.rate,skill);
   const effective=statusBaseRateFor(d,f.id,rate);
   assert(rate>=0&&rate<=1,JSON.stringify(f));
   const st=d.statusEffects.get(f.id),control=['skip_until_hit','skip_once','skip_chance','petrify','random_target','charm'].includes(st.kind);
   // Same shared chance function used by the engine; gear probes compare no bonus/+50%/+100%.
   const final=(boss,gear,tier)=>enemyStatusChance(d,{boss,statusAffinity:{[f.id]:tier},statusHits:{},controlGuardUntil:0},1,f.id,effective*(1+gear),control);
   rates.push({job:j.id,skill:base.id,level,active,path:f.path,id:f.id,base:f.rate,effective,
     normal:final(false,0,'〇'),normalEnchant:final(false,.5,'〇'),boss:final(true,0,'〇'),bossEnchant:final(true,1,'◎')});
  }
 }
}
function recordEnemy(e,source,rank){
 const before=structuredClone(e.skillProfile?.skills??[]);
 reassessEnemyProfile(e,rank);
 const after=e.skillProfile?.skills??[];
 const rows=[];
 for(const [i,s] of after.entries()){
  const prior=before[i],old=prior?.ailments??(prior?.status?[{id:prior.status,rate:prior.statusRate}]:[]);
  const next=s.ailments??(s.status?[{id:s.status,rate:s.statusRate}]:[]);
  for(const [j,a] of next.entries()){
   if(!ids.has(a.id))continue;
   const raw=old[j];
   rows.push({skill:s.id,id:a.id,targets:s.targets??1,oldId:raw?.id??null,old:raw?.rate??0,base:a.rate,
     effective:statusBaseRateFor(d,a.id,a.rate),resist50:statusBaseRateFor(d,a.id,a.rate)*.5,turns:a.turns??d.statusEffects.get(a.id).turns});
  }
 }
 if(e.status&&ids.has(e.status))rows.push({skill:'fallback',id:e.status,base:e.statusRate,effective:statusBaseRateFor(d,e.status,e.statusRate)});
 enemies.push({id:e.monsterId??e.id,source,rank,profile:!!e.skillProfile,skills:after.length,rows});
}
for(const m of d.monsters.values())recordEnemy({monsterId:m.id,skillProfile:structuredClone(m.skillProfile),status:m.status,statusRate:m.statusRate},'master',m.rank);
const rules=activeWorldEnemyCombatRules(d);
for(const node of d.worldRoutes.nodes.filter(x=>!x.pending)){
 const seen=new Set();
 for(const [role,pool] of Object.entries(formations(d,node,2,17)))for(const f of pool??[]){
  if(!f.foes)continue;
  for(const e of prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})){
   const key=JSON.stringify([e.monsterId,e.skillProfile]);if(seen.has(key))continue;seen.add(key);
   recordEnemy(e,node.id,node.rank);
  }
 }
}
for(const t of JOB_ARENA_TIERS)recordEnemy(makeEnemy(d,t.enemyId,{lv:t.recommendedLevel,boss:true}),t.id,t.rank);
for(const [id,s] of d.statusEffects)statuses.push({id,items:[...d.items.values()].filter(i=>i.effect==='cure_status'&&curedBy(s,i.name)).map(i=>[i.id,i.shopRank]),activeSkillLevels:skills.filter(x=>x.active&&x.cures.includes(id)).length});
assert.equal(jobs.length,50);assert.equal(statuses.length,20);
const summary={jobs:jobs.length,masterSkills:d.skills.size,activeSkills:jobs.reduce((a,j)=>a+j.active,0),skillLevels:skills.length,activeSkillLevels:skills.filter(s=>s.active).length,statusSources:rates.length,activeStatusSources:rates.filter(r=>r.active).length,modifierRows:modifiers.length,activeModifierRows:modifiers.filter(r=>r.active).length,monsterDefinitions:d.monsters.size,profiledMonsters:enemies.filter(e=>e.source==='master'&&e.profile).length,encounterProfileRows:enemies.filter(e=>e.source!=='master').length,enemyAilmentRows:enemies.flatMap(e=>e.rows).length,changedEnemyRows:enemies.flatMap(e=>e.rows).filter(r=>r.oldId!=null&&(r.oldId!==r.id||r.old!==r.effective)||r.oldId===null&&r.old===0).length,sites:new Set(enemies.filter(e=>e.source!=='master').map(e=>e.source)).size,statuses};
writeFileSync(process.argv[2]??'audit-live.json',JSON.stringify({summary,jobs,skills,rates,modifiers,enemies},null,0));console.log(JSON.stringify(summary,null,2));
