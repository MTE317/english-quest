// Replay earned saves from the listed artifact cohorts; no active save is modified.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {gearDef,canEquip,maxHp,maxMp,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
assert(process.argv[2],'pass the directory containing the three unzipped #764 artifact folders');
const root=resolve(process.argv[2]);
const cohorts=new Set(['natural-tactical-80-magic','natural-standard-95-balanced','natural-tactical-95-balanced']);
const rate=80;
const dataset=[];
for(const grp of readdirSync(root).filter(n=>cohorts.has(n)).sort()){
 for(const file of readdirSync(resolve(root,grp)).filter(n=>['7801.json','7901.json'].includes(n)).sort()){
  const d=JSON.parse(readFileSync(resolve(root,grp,file),'utf8'));
  for(const f of Object.values(d.results))for(const r of f.runs)for(const s of r.step5Snapshots){
   if(s.stage!=='S0'||![3,5,7].includes(s.star))continue;
   assert.equal(s.source.campaignCommit,'b99eade1c20dd2aff9f20362ba7b5ed94a986522');
   assert.equal(s.diary,false);
   dataset.push({group:grp,s});
  }
 }
}
assert.equal(dataset.length,36,'preserve the selected set of earned states');
const live=await loadLiveData(),data=liveStats(live),rules=activeWorldEnemyCombatRules(live);
const rows=[];
for(const {group,s} of dataset){
 const node=data.worldRoutes.nodes.find(n=>n.id===s.siteId);
 assert(node&&node.rank===s.star);
 assert.equal(s.game.party.length,6);
 const levels=s.game.party.map(m=>m.lv);
 const partyLoad=s.game.party.map(m=>Object.fromEntries(Object.entries(m.equip).filter(([,it])=>it).map(([slot,it])=>{
  const def=gearDef(data,it);
  assert(m.lv>=equipmentRequiredLevel(def,data),'borrowed or ineligible equipped item');
  return [slot,def.star];
 })));
 s.game.party.forEach(m=>assert(equipmentWeight(data,m).ok,'earned snapshot overweight'));
 const maxWhole=Math.max(...partyLoad.flatMap(Object.values));
 const maxWeapon=Math.max(...partyLoad.map(m=>m.weapon??0));
 const maxBody=Math.max(...partyLoad.map(m=>m.body??0));
 const pools=formations(data,node,1,95371);
 for(const [role,all] of Object.entries(pools))if(['normal','boss','midboss'].includes(role))for(const [j,f] of all.entries()){
  const seed=seedFor('eq760-real-entry',s.star,node.id,s.seedIndex,j);
  for(const arm of ['as-is','full']){
   const g=structuredClone(s.game);
   if(arm==='full')for(const m of g.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);m.persist=[];m.persistState={};}
   let statuses=0;
   const enemies=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
   const b=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
   const r=runBattle(data,g,b,seed,rate/100,s.profile,{maxQuestions:200,priorityDiagnostic:{},onStatusEnter:({side})=>{if(side==='ally')statuses++}});
   rows.push({group,sourceSeed:s.seedIndex,stage:s.stage,star:s.star,site:s.siteId,lv:[Math.min(...levels),Math.max(...levels)],maxWhole,maxWeapon,maxBody,partyLoad,role,arm,seed,outcome:r.outcome,nQ:r.questions,earlyAction:r.enemiesBeforeFirstAlly,enemyActions:r.enemyActions,knockouts:r.knockouts,hpPct:r.hpRemainingPct,mpPct:r.mpRemainingPct,statuses});
 }
}
}
console.log(JSON.stringify({source:'/actions/runs/50461180365',basis:'b99eade1c20dd2aff9f20362ba7b5ed94a986522',states:dataset.length,rate,rows}));
