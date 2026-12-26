// Conditional matched site test; same published formations, levels, gear tiers,
// skill budgets and seed for every region. Deliberately no XP, loot, route gates,
// rare/bounty encounters or incense. Not a natural campaign nor regional unlock.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,spec,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,pinEnemyStatsForSite} from '../../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {activeWorldEnemyCombatRules,recoverAfterBattle} from '../../js/dungeon.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {makeEncounter} from '../../js/encounter.js';
import {createBattle,finishBattle} from '../../js/battle.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp} from '../../js/character.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {runBattle,seedFor} from './replay-candidate.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const base=await loadLiveData(), pin={worldVersion:2};
pinEnemyStatPreview(base,pin);pinEnemyActionCounts(base,pin);
spec.jobs=defaultPartySpecs(base).map(m=>m.job);
const ap={5:8042,10:17708,11:20482,12:22840};
const roadTune=process.env.ROAD_TUNE==='1';
const stars=roadTune?[5]:process.env.STARS?.split(',').map(Number)??[5,10,11,12],seeds=roadTune?[1226,2777,9011,18301]:[317,811,1226];
const count=Number(process.env.SEED_COUNT??2),freshOnly=process.env.FRESH_ONLY==='1';
const roleOrder=['normal','strong','midboss','boss','bounty'];
const configs=roadTune?[{id:'same-80',acc:.8,offset:0},{id:'road-hp90',acc:.8,offset:0}]:[{id:'same-100',acc:1,offset:0},{id:'same-80',acc:.8,offset:0},{id:'old-100',acc:1,offset:-2}];
for(const star of stars){
 const setups=new Map();
 for(const p of configs){
  const {game}=fixture(base,{star,stage:2,lv:star*10,ap:ap[star],offset:p.offset,rarities:[[2,100]],enh:[3],useful:.7},{supplies:'starter'});
  // Standardized finite supplies, purchased in normal play but here a fixed lab fixture.
  game.items={life_drop:4,vital_l:6,mana_l:6,grand_incense:2,panacea:3,antidote:2};
  setups.set(p.id,game);
 }
 for(const [index,node] of base.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending).entries()){
  if(roadTune&&![8,12].includes(index+1))continue;
  const run={...structuredClone(pin),...activeWorldEnemyCombatRules(base),dungeonId:node.id};
  pinEnemyStatsForSite(base,run,node);
  const d=enemyActionDataForRun(encounterStatsForRun(base,run),run);
  const rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id).sort((a,b)=>a.floor-b.floor);
  const hasBoss=rows.some(row=>row.worldFixedEncounter?.boss||row.lastBattleIsBoss);
  for(const p of configs){
   if(p.offset!==0&&!hasBoss)continue;
   for(const seed of seeds.slice(0,count)){
    const g=structuredClone(setups.get(p.id));
    let budget=horizonAllowance(d,g),completed=0,questions=0,bossReached=false,bossWon=false,roadWins=0,roadFights=0,ending='clear',bossFresh=null;
    const mk=(row)=>{const foes=prepareBenchmarkEnemies(makeEncounter(d,node.id,row.floor,rngFor(seedFor(seed,node.id,row.floor))),{...run,floor:row.floor});applyEnemyConcepts(run,foes);return foes;};
    const lastBoss=rows.filter(row=>mk(row).some(e=>currentEncounterRole(d,e)==='boss')).at(-1);
    const battle=(g,row,budget,first)=>{
     const foes=mk(row),s=seedFor(seed,node.id,row.floor,'answer');
     const role=roleOrder[Math.max(...foes.map(e=>roleOrder.indexOf(currentEncounterRole(d,e))))];
     if(roadTune&&p.id==='road-hp90'&&row.floor>=3&&['normal','strong'].includes(role))for(const e of foes){e.hp=e.maxHp=Math.round(e.maxHp*.9);if(e.baseStats)e.baseStats.hp=e.maxHp;}
     const b=createBattle(d,g,{enemies:foes,seed:s,firstBattle:first,canFlee:false,horizonMpBudget:budget??null});
     globalThis.__championMemo=true;
     const r=runBattle(d,g,b,s,p.acc,'expert',{maxQuestions:220,recoveryPolicy:true});
     globalThis.__championMemo=false;return {r,b,role};
    };
    if(freshOnly){
      const road=rows.find(row=>row.worldEncounter?.formation);
      for(const row of [road,lastBoss].filter(Boolean)){
        const test=structuredClone(setups.get(p.id)),{r,role,b}=battle(test,row,horizonAllowance(d,test),true);
        console.log(JSON.stringify({star,region:node.region??1,site:'S'+star+'-'+(index+1),mode:p.id,seed,role,floor:row.floor,outcome:r.outcome,questions:r.questions,ko:r.knockouts,hpRemain:r.hpRemainingPct,enemyHpRemainingPct:Math.round(100*b.enemies.reduce((a,e)=>a+Math.max(0,e.hp),0)/b.enemies.reduce((a,e)=>a+e.maxHp,0))}));
      }
      continue;
    }
    if(lastBoss){
      const fresh=structuredClone(setups.get(p.id));
      const {r}=battle(fresh,lastBoss,horizonAllowance(d,fresh),true);bossFresh=r.outcome;
    }
    for(const row of rows){
      if(completed)autoRecover(d,g,{useItems:true});
      const {r,b,role}=battle(g,row,budget,completed===0);
      if(role==='boss'){bossReached=true;bossWon=r.outcome==='win';}
      if(['normal','strong'].includes(role)){roadFights++;roadWins+=Number(r.outcome==='win');}
      questions+=r.questions;
      if(r.outcome!=='win'){ending=r.outcome;break;}
      completed++;budget=b.horizonMpBudget;finishBattle(d,g,b);recoverAfterBattle(d,g);
    }
    console.log(JSON.stringify({star,region:node.region??1,site:'S'+star+'-'+(index+1),mode:p.id,seed,floors:rows.length,hasBoss:Boolean(lastBoss),completed,ending,questions,bossReached,bossWon,bossFresh,roadWins,roadFights}));
   }
  }
  console.error(star,index+1,node.region??1,rows.length);
 }
}
