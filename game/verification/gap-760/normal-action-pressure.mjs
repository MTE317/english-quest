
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
assert(process.argv[2],'pass the directory containing the #764 artifact directories');
const root=resolve(process.argv[2]);
const groups=new Set(['natural-standard-65-balanced','natural-standard-80-balanced','natural-tactical-80-balanced']);
const rate=80;
const dataset=[];
for(const grp of readdirSync(root).filter(n=>groups.has(n)).sort()){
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
 const pools=formations(data,node,2,827912);
 for(const [role,all] of Object.entries(pools))if(role==='normal')for(const [j,f] of all.entries()){
  const seed=seedFor('eq760-normal-pressure-holdout',s.star,node.id,s.seedIndex,j);
  for(const arm of ['as-is','faster-extra-action']){
   const g=structuredClone(s.game);
   let statuses=0;
   const enemies=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
   const fast=enemies.filter(e=>!e.eliteId&&!e.boss&&!(e.actionCount>1)).sort((x,y)=>y.spd-x.spd)[0];
   if(arm==='faster-extra-action'&&fast)fast.actionCount=2;
   let healSkills=0,mpHpItems=0,healerTurns=0,weaponAttackInputs=0,guards=0,blocked=0;
   const b=createBattle(data,g,{enemies,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,g)??null});
   const r=runBattle(data,g,b,seed,rate/100,s.profile,{maxQuestions:200,priorityDiagnostic:{},onStatusEnter:({side})=>{if(side==='ally')statuses++},onAction(a){
       if(a.blocked){blocked++;return;}
       if(g.party[a.slot]?.job==='white_mage')healerTurns++;
       if(a.type==='attack')weaponAttackInputs++;
       if(a.type==='redesignGuard')guards++;
       const kind=data.skills.get(a.skillId)?.kind;
       if(a.type==='skill'&&['heal','heal_all','cure','cure_all','revive','drain'].includes(kind))healSkills++;
       const item=data.items?.get(a.itemId);
       if(a.type==='item'&&['heal_hp','heal_mp','revive_pct','cure_status'].includes(item?.effect))mpHpItems++;
    }});
   rows.push({group,sourceSeed:s.seedIndex,stage:s.stage,star:s.star,site:s.siteId,lv:[Math.min(...levels),Math.max(...levels)],maxWhole,maxWeapon,maxBody,partyLoad,eligibleExtra:!!fast,role,arm,seed,healSkills,mpHpItems,healerTurns,weaponAttackInputs,guards,blocked,outcome:r.outcome,nQ:r.questions,earlyAction:r.enemiesBeforeFirstAlly,enemyActions:r.enemyActions,knockouts:r.knockouts,hpPct:r.hpRemainingPct,mpPct:r.mpRemainingPct,statuses});
 }
}
}
console.log(JSON.stringify({source:'/actions/runs/50461180365',basis:'b99eade1c20dd2aff9f20362ba7b5ed94a986522',states:dataset.length,rate,rows}));
