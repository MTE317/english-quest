// Standalone early tempo screening. Does not alter the world or campaign.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots,standalone} from '../difficulty-step5/replay.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
const [file,cohort='screen',correct='80',reps='8']=process.argv.slice(2);
assert(['screen','holdout'].includes(cohort)&&[65,80].includes(+correct)&&Number.isSafeInteger(+reps)&&+reps>0);
const captured=readSnapshots(file).filter(p=>p.star===1&&['S0','S1'].includes(p.stage)&&p.composition==='balanced'&&
 !p.source.prep&&p.source.campaignCommit==='91df84c72b18c82dc2991c0e7f044a0dbe9da7ed');
const starters=[...new Map(captured.filter(p=>p.stage==='S0').map(p=>[p.profile,p])).values()];
const parties=[...starters,...captured.filter(p=>p.stage==='S1')];
assert(starters.length&&parties.length>starters.length);
const live=await loadLiveData(), pin={};
pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin),rules=activeWorldEnemyCombatRules(live);
const sites=data.worldRoutes.nodes.filter(n=>n.rank===1&&!n.pending&&data.dungeonFloors.some(f=>f.dungeonId===n.id));
const arms={control:[1,1],shorter:[.88,1],pressure:[1,1.08],both:[.88,1.08]};
const salt=seedFor('early-tempo',cohort),metrics=['outcome','questions','rounds','initialDamagePct','enemyActions','knockouts','hpSpent','mpSpent'];
for(const site of sites){
 const list=formations(data,site,+reps,salt).normal; if(!list.length)continue;
 for(const p of parties)for(const [i,f] of list.entries()){
  const seed=seedFor('early-tempo-answers',cohort,site.id,i);
  const results={};
  for(const [arm,[hp,power]] of Object.entries(arms)){
   const foes=structuredClone(f.foes);
   for(const e of foes){
    e.hp=e.maxHp=Math.max(1,Math.round(e.maxHp*hp));e.str=Math.round(e.str*power);e.mag=Math.round(e.mag*power);
    if(e.baseStats)e.baseStats={...e.baseStats,hp:e.maxHp,str:e.str,mag:e.mag};
   }
   const raw=standalone(data,p,site,{...f,foes},'normal',seed,+correct,rules,{publishedNewBattle:true});
   results[arm]=Object.fromEntries(metrics.map(k=>[k,raw[k]]));
  }
  console.log(JSON.stringify({party:p.id,profile:p.profile,stage:p.stage,star:1,site:site.id,cohort,accuracy:+correct,seed,results}));
 }
}
