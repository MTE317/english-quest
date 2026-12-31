import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {skillMaxLevel,learnSkill,upgradeSkill,effectiveSkill,jobSkills} from '../../js/growth.js';
import {xpToNext,gainXp,computeStats} from '../../js/character.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../../js/magic-stone-unique-data.js';
import {MAGIC_STONE_RECIPES} from '../../js/magic-stone-recipe-data.js';
import {magicSiteImprints,magicCoreId,rollMagicUniqueMaterials} from '../../js/magic-stone-economy.js';
import {catalystSources} from '../../js/fixed-equipment-economy.js';
import {makeEnemy,createBattle,battleRewards} from '../../js/battle.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {discoverAfterClear} from '../../js/world-discovery.js';
import {rollBattleLoot} from '../../js/loot.js';
import {fixedSiteForNode} from '../../js/fixed-equipment-acquisition.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import assert from 'node:assert/strict';
const d=await loadPublicGameData(),g=createNewGame(d,defaultPartySpecs(d));
const bad=[], out={}; let totalAP=0,totalLevels=0,totalSkills=0;
for(const j of d.jobs){
 const m=structuredClone(g.party[0]); Object.assign(m,{job:j.id,visitedJobs:[j.id],ap:100000,learned:[],skillLevels:{},loadout:{actions:[],passives:[],ultimates:[]},equip:{},lv:120});
 let total=0;
 const ss=jobSkills(d,j.id,m);
 if(!ss.length||ss.filter(s=>s.isFinal).length!==1)bad.push(['job skills',j.id,ss.length]);
 for(const s of [...ss.filter(s=>!s.isFinal),...ss.filter(s=>s.isFinal)]) {
 try{
  const before=m.ap; learnSkill(d,m,s.id); assert.equal(before-m.ap,s.apToLearn);total+=s.apToLearn;totalSkills++;
  for(let level=1;level<=skillMaxLevel(s);level++){
   if(level>1){const before=m.ap;upgradeSkill(d,m,s.id);assert.equal(before-m.ap,s.effect.levels[level-2].ap);total+=s.effect.levels[level-2].ap;}
   const resolved=effectiveSkill(d,m,s);
   assert.ok(Number.isSafeInteger(resolved.mp)&&resolved.mp>=0,s.id);
   assert.equal(resolved.cost,s.cost); const visit=(obj,path='')=>{if(typeof obj==='number')assert(Number.isFinite(obj),path);else if(obj&&typeof obj==='object')for(const [key,val] of Object.entries(obj))visit(val,path+'.'+key)};
   visit(resolved.effect); if(resolved.effect.st)assert(d.statusEffects.has(resolved.effect.st[0]));
   for(const el of resolved.elements??[])assert(d.elements.has(el));
   totalLevels++;
  }
 }catch(e){bad.push(['skill',j.id,s.id,e.message])}
 }
 totalAP+=total;
 if(total!==100000-m.ap)bad.push(['ap mismatch',j.id,total,m.ap])
}
out.skillChecks={totalSkills,totalLevels,totalAP};
let xp=0,prev=0;for(let lv=1;lv<120;lv++){const n=xpToNext(d,lv);if(!Number.isSafeInteger(n)||n<=0||n<prev)bad.push(['xp curve',lv,n,prev]);xp+=n;prev=n;}out.xp={levels:119,cumulative:xp,last:prev};
let stat=0; for(const j of d.jobs){const m=structuredClone(g.party[0]);Object.assign(m,{job:j.id,visitedJobs:[j.id],equip:{},lv:1,hp:1,mp:0,xp:0});try{assert.equal(gainXp(d,m,xp),119);assert.equal(m.lv,120);assert.equal(m.xp,0);stat++; for(const [key,value] of Object.entries(computeStats(d,m)))if(typeof value==='number')assert(Number.isFinite(value),key);}catch(e){bad.push(['growth',j.id,e.message]);}}out.growthJobs=stat;
// Positive-probability discoveries with actual gate conditions, not simulated combat or natural earned progress.
for(let iteration=0;iteration<200;iteration++){
 const before=g.worldJourney.seen.length;
 for(const node of d.worldRoutes.nodes.filter(n=>g.worldJourney.seen.includes(n.key))){
 g.cleared[node.id]=1; discoverAfterClear(d,g,{dungeonId:node.id,worldDiscoveryVersion:d.worldDiscovery.version,cleared:true,state:'cleared',bossDefeated:!!node.bossId},()=>0);}
 if(g.worldJourney.seen.length===before)break;
}
out.reach= {nodes:g.worldJourney.seen.length,regions:g.worldJourney.stones.length,clears:Object.keys(g.cleared).length};
const bySite=new Map(), active=new Set(), allMaterials=new Set();let patterns=0, placements=0, bountyPlacements=0;
for(const n of d.worldRoutes.nodes){
 const local=new Set();bySite.set(n.id,local);
 for(const s of n.sections??[])for(const p of s.formation?.patterns??[]){
  if(!(p.weight>0))continue; patterns++;
  for(const id of p.enemies)local.add(id);
 }
 for(const b of Object.values(n.fixedBattles??{}))for(const id of b.enemies){local.add(id);placements++}
 for(const b of n.bounties??[]){local.add(b.id);bountyPlacements++}
 for(const [key,rows] of Object.entries(d.worldEnemyRedesign.bountyEscorts??{})) if(key.startsWith(n.key+'|'))for(const [ids,w] of rows)if(w>0)for(const id of ids)local.add(id);
 for(const id of local){active.add(id);const e=makeEnemy(d,id,{dungeonId:n.id});for(const key of ['lv','hp','maxHp','str','mag','def','res','spd','mp'])if(!Number.isFinite(e[key]))bad.push(['nonfinite enemy',id,n.id,key,e[key]]); for(const c of catalystSources(e.types))allMaterials.add(c);}
 for(const id of magicSiteImprints(n.id))allMaterials.add(id);
 allMaterials.add(magicCoreId(n.rank));
}
out.active={patterns,placements,bountyPlacements,ids:active.size,sites:bySite.size};
let unique=0,mismatch=0; for(const r of MAGIC_STONE_UNIQUE_MATERIALS){
 const actual=[...bySite.entries()].filter(([site,ids])=>ids.has(r.enemyId)).map(([site])=>site);
 if(!actual.length){bad.push(['material unreachable',r.id,r.enemyId,r.sites]);continue;}
 for(const site of r.sites) if(!actual.includes(site)){mismatch++;bad.push(['source mismatch',r.id,site,actual]);}
 for(const site of actual) if(!r.sites.includes(site)){mismatch++;bad.push(['missing source display',r.id,site,r.sites]);}
 const e=rollMagicUniqueMaterials(r.minStar,[{id:r.enemyId,hp:0}],()=>0); if(e[r.id]!==1)bad.push(['drop failure',r.id]); else {unique++;allMaterials.add(r.id);}
}
out.material={unique,mismatch,possible:allMaterials.size,recipes:MAGIC_STONE_RECIPES.length};
for(const r of MAGIC_STONE_RECIPES)for(const opt of r.options)for(const m of opt)if(!allMaterials.has(m.id))bad.push(['recipe material missing',r.itemId,m.id]);
for(const tier of JOB_ARENA_TIERS){const n=d.worldRoutes.nodes.find(n=>n.id===tier.gateSiteId); if(!n||!g.worldJourney.seen.includes(n.key)||!bySite.get(n.id).has(tier.gateBossId))bad.push(['arena gate',tier]);}
out.badCount=bad.length; console.log(JSON.stringify(out,null,2));console.log(JSON.stringify(bad.slice(0,100),null,2));

// Second check performed in a separate invocation with independent new-game fixtures.
const base=createNewGame(d,defaultPartySpecs(d));
const byId=new Map(d.worldRoutes.nodes.map(n=>[n.id,n]));
const rewardBad=[]; let count=0; let stats=0; const keys=new Set();
for(const row of MAGIC_STONE_UNIQUE_MATERIALS)for(const site of row.sites){
 const n=byId.get(site),game=structuredClone(base),e=makeEnemy(d,row.enemyId,{dungeonId:site});
 const isFixed=Object.values(n.fixedBattles).some(b=>b.enemies.includes(row.enemyId));
 const isBounty=n.bounties.some(b=>b.id===row.enemyId); e.bounty=isBounty; if(isFixed)e.boss=true;
 e.hp=0;
 const run={fixedEquipmentSchema:game.fixedEquipmentSchema,worldVersion:2,affixDesignVersion:4,dropRarityGeneration:1,adventureStonesV3:true,adventureSiteV4:site,fixedEquipmentDropSite:fixedSiteForNode(n.rank,site)};
 try{
  const result=rollBattleLoot(d,game,site,1,[e],()=>0,{ruleSnapshot:run,equipmentRng:()=>.5,magicRng:()=>0});
  assert.equal(result.materials.find(m=>m.id===row.id)?.count,1);
  assert.ok(result.materials.every(m=>d.materials.has(m.id)&&Number.isSafeInteger(m.count)&&m.count>0));
  assert.ok(result.gear.every(g=>d.fixedEquipmentCatalog.get(g.id)&&[0,1,2,3].includes(g.quality)));
  assert.equal(game.nextUid,base.nextUid+result.gear.length);
  count++;
 }catch(error){rewardBad.push(['reward',row.id,site,error.message])}
}
for(const j of d.jobs){const m=structuredClone(base.party[0]);Object.assign(m,{job:j.id,equip:{},loadout:{actions:[],passives:[],ultimate:[]}});for(let lv=1;lv<=120;lv++){m.lv=lv;const data=computeStats(d,m);for(const [key,value] of Object.entries(data)){if(typeof value==='number')assert.ok(value>=0&&Number.isFinite(value),j.id+':'+lv+':'+key);}stats++;}}
let ap=0;const roles={normal:12,strong:18,midboss:24,boss:36,bounty:36};
for(const n of d.worldRoutes.nodes)for(const [id,boss,bounty] of [
 ...[...new Set(n.sections.flatMap(s=>s.formation.patterns.flatMap(p=>p.enemies)))].map(id=>[id,false,false]),
 ...[...new Set(Object.values(n.fixedBattles).flatMap(f=>f.enemies))].map(id=>[id,d.monsters.get(id).isBoss,false]),
 ...(n.bounties??[]).map(b=>[b.id,false,true])
]){
 const game=structuredClone(base),e=makeEnemy(d,id,{dungeonId:n.id,boss});e.bounty=bounty;
 game.party.forEach((m,i)=>{m.lv=n.level??Math.max(1,(n.rank-1)*10);if(i===0)m.hp=0;});
 const b=createBattle(d,game,{enemies:[e],seed:1});
 try{
  const r=battleRewards(d,game,b,{dungeonId:n.id}),role=currentEncounterRole(d,e),expected=roles[role];
  assert.deepEqual(r.ap,[0,expected,expected,expected,expected,expected]);
  assert.ok(r.xp.every(x=>Number.isSafeInteger(x)&&x>=0)); 
  ap++;keys.add(n.rank+':'+role);
 }catch(error){rewardBad.push(['ap',n.id,id,error.message])}
}
console.log(JSON.stringify({sourceRewardChecks:count,growthStatChecks:stats,apChecks:ap,starRoleCells:keys.size,problems:rewardBad.length,examples:rewardBad.slice(0,60)},null,2))
if(bad.length||rewardBad.length)process.exitCode=1;
