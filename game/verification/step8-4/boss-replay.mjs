// Isolate boss HP/direct offensive-stat candidates for four preselected
// outliers, holding formation, Lv, gear, supplies, AI, and paired seeds fixed.
// NOT public balance changes; do not expose encounter names or mechanics.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,spec,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,pinEnemyStatsForSite} from '../../js/encounter-stat-preview.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {makeEncounter} from '../../js/encounter.js';
import {createBattle,makeEnemy} from '../../js/battle.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {defaultPartySpecs} from '../../js/game-state.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor} from '../step8-3/replay-candidate.mjs';
import {rngFor} from '../../../sim/balance.mjs';
const base=await loadLiveData(),pin={worldVersion:2};
pinEnemyStatPreview(base,pin);pinEnemyActionCounts(base,pin);
spec.jobs=defaultPartySpecs(base).map(m=>m.job);
const ap={5:8042,10:17708,12:22840};
const confirm=process.env.CONFIRM==='1',extended=process.env.EXTENDED==='1';
const targets=extended||confirm?[[10,1],[12,7]]:[[5,1],[10,1],[12,6],[12,7]];
const seeds=confirm?[577,1361,2531,3779,4861,5897,7499,8971]:extended?[197,353,649,1237,1901,2401,4357,5101,6203,7121,8293,9803]:[1019,1217,1611,2027,2341,3127,4409,5209,6011,7211,8011,9973];
const candidates=extended?[['A',1,1],['E',.85,.90],['F',.80,.90],['G',.85,.85]]:[['A',1,1],['B',.9,1],['C',1,.95],['D',.9,.95]];
for(const [star,index] of targets){
 const node=base.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending)[index-1];
 const run={...structuredClone(pin),...activeWorldEnemyCombatRules(base),dungeonId:node.id};
 pinEnemyStatsForSite(base,run,node);
 const d=enemyActionDataForRun(encounterStatsForRun(base,run),run);

 const rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id).sort((a,b)=>a.floor-b.floor);
 const mk=(row,seed)=>{const es=prepareBenchmarkEnemies(makeEncounter(d,node.id,row.floor,rngFor(seedFor(seed,node.id,row.floor))),{...run,floor:row.floor});applyEnemyConcepts(run,es);return es;};
 const row=rows.filter(row=>mk(row,1).some(e=>currentEncounterRole(d,e)==='boss')).at(-1);
 for(const gear of confirm?['rare+3','epic+5']:['rare+3']){
 const {game}=fixture(base,{star,stage:2,lv:star*10,ap:ap[star],offset:0,rarities:[[gear==='rare+3'?2:3,100]],enh:[gear==='rare+3'?3:5],useful:.7},{supplies:'starter'});
 game.items={life_drop:4,vital_l:6,mana_l:6,grand_incense:2,panacea:3,antidote:2};
 for(const [candidate,hp,atk] of confirm?[['A',1,1],star===10?['E',.85,.90]:['F',.80,.90]]:candidates){
  for(const accuracy of confirm?[1,.9,.8]:[1,.8]){
   let wins=0,questions=0;
   for(const seed of seeds){
    const g=structuredClone(game),es=mk(row,seed);
    // Production arm is the authored makeEncounter result. Control restores the original
    // stat keys from the same pinned placement without modifying mechanics or rewards.
    if(candidate==='A')for(const e of es.filter(e=>currentEncounterRole(d,e)==='boss')){
     const old=makeEnemy({...d,currentBattleOnly:false},e.monsterId,{dungeonId:node.id,boss:true});
     e.hp=e.maxHp=old.maxHp;e.str=old.str;e.mag=old.mag;
     if(e.baseStats)Object.assign(e.baseStats,{hp:old.maxHp,str:old.str,mag:old.mag});
    }
    const s=seedFor(seed,node.id,row.floor,'answer'),b=createBattle(d,g,{enemies:es,seed:s,canFlee:false,firstBattle:true,horizonMpBudget:horizonAllowance(d,g)??null});
    globalThis.__championMemo=true;
    const r=runBattle(d,g,b,s,accuracy,'expert',{maxQuestions:220,recoveryPolicy:true});globalThis.__championMemo=false;
    console.log(JSON.stringify({star,region:node.region??1,site:'S'+star+'-'+index,bossKind:node.bossKind??null,gear,candidate,hp,atk,accuracy,seed,cohort:seeds.indexOf(seed)<6?'tuning':'holdout',outcome:r.outcome,questions:r.questions,remainingPct:Math.round(100*b.enemies.reduce((a,e)=>a+Math.max(0,e.hp),0)/b.enemies.reduce((a,e)=>a+e.maxHp,0))}));
    wins+=Number(r.outcome==='win');questions+=r.questions;
   }
   console.error(star,index,gear,candidate,accuracy,wins+'/'+seeds.length,Math.round(questions/seeds.length));
  }
 }
}
}
