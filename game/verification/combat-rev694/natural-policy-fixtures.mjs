// Archived or newly generated STEP5 snapshots, unchanged equipment/AP/unlocks.
import assert from 'node:assert/strict';
import { readSnapshots, legalRoute } from '../difficulty-step5/replay.mjs';
import { formations, prepareBenchmarkEnemies } from '../star-winrate/measure.mjs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { runBattle, seedFor } from './tactics-combat.mjs';
import { createBattle } from '../../js/battle.js';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';
import { activeOnHitStacking } from '../../js/on-hit-status.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { availableJobs } from '../../js/growth.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { maxHp,maxMp } from '../../js/character.js';

const [path,samplesArg='2',perCellArg='2',scope='full']=process.argv.slice(2);
const samples=Number(samplesArg),perCell=Number(perCellArg);
assert(path&&samples>0&&perCell>0);
const data=await loadLiveData();
const input=readSnapshots(path).filter(s=>s.profile==='standard'&&!s.diary&&(scope!=='screen'||s.composition==='balanced'&&[1,4,7].includes(s.star)&&['S0','S2'].includes(s.stage)));
const rules=activeWorldEnemyCombatRules(data);
const seen=new Set(), quotas=new Map();
for(const s of input){
 const k=[s.star,s.stage,s.composition??'balanced'].join(':');
 const identity=k+':'+s.partySeed;
 if(seen.has(identity)||(quotas.get(k)??0)>=perCell)continue;
 seen.add(identity);quotas.set(k,(quotas.get(k)??0)+1);
 const g=s.game, available=new Set(availableJobs(data,g).map(j=>j.id));
 const problems=[];
 for(const m of g.party){
  if(!available.has(m.job))problems.push('job is not released in snapshot');
  if(equipmentWeight(data,m)?.ok===false)problems.push('overweight equipment');
  const equipped=[...m.loadout?.actions??[],...m.loadout?.passives??[],...[].concat(m.loadout?.ultimate??[]).filter(Boolean)];
  if(equipped.some(id=>!m.learned?.includes(id)||!data.skills.has(id)))problems.push('unlearned or removed equipped skill');
  if((m.skillRefreshVersion??0)<15)problems.push('archived skill refresh below v15');
 }
 if(problems.length){console.log(JSON.stringify({kind:'coverage',coverage:'snapshot-ineligible',key:k,partySeed:s.partySeed,problems:[...new Set(problems)]}));continue;}
 const all=data.worldRoutes.nodes.filter(n=>n.rank===s.star&&!n.pending);
 const sort=[...new Set([all.find(n=>n.id===s.siteId),...all].filter(Boolean))];
 for(const enemyRole of ['normal','boss']){
  let chosen;
  for(const node of sort){
   const f=formations(data,node,1,6942401)[enemyRole][0];
   if(f&&legalRoute(data,g,node)){chosen={f,node};break;}
  }
  if(!chosen){console.log(JSON.stringify({kind:'coverage',coverage:'no-legal-formation',key:k,partySeed:s.partySeed,enemyRole}));continue;}
  const {f,node}=chosen;
  for(const accuracy of (scope==='screen'?[.8]:[.65,.8,.95,1]))for(let i=0;i<samples;i++){
   const seed=seedFor('694-natural-tactic',identity,enemyRole,i);
   for(const agent of ['basic','tactical']){
    const live=structuredClone(g);
    for(const m of live.party){m.hp=maxHp(data,m);m.mp=maxMp(data,m);m.persist=[];m.persistState={};}
    const foes=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
    const battle=createBattle(data,live,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(data,live),onHitStackingGeneration:activeOnHitStacking(data)});
    const raw=runBattle(data,live,battle,seed,accuracy,agent==='basic'?'beginner':'expert',{maxQuestions:180});
    console.log(JSON.stringify({scope:'natural-policy',kind:'battle',key:k,stage:Number(s.stage.slice(1)),mode:'unchanged',star:s.star,accuracy,enemyRole,site:node.id,floor:f.floor,partySeed:s.partySeed,seed,agent,matchingUses:0,inheritedUses:0,...raw}));
   }
  }
 }
}