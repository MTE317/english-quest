import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {createBattle,makeEnemy} from '../../js/battle.js';
import {makeEncounter} from '../../js/encounter.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
const data=await loadLiveData();spec.jobs=defaultPartySpecs(data).map(x=>x.job);
// Optional PREPARED=1: recommended level and higher-rarity +5 equipment.
const prepared=process.env.PREPARED==='1';
const tier=JOB_ARENA_TIERS[+process.argv[2]-1],site=data.worldRoutes.nodes.find(n=>n.id===tier.gateSiteId);
const gateLv=makeEncounter(data,site.id,site.battles,()=>.5,{boss:true}).find(e=>e.boss).lv;
const n=Number(process.argv[3]??12);
for(const [phase,lv] of (prepared?[['prepared',Math.max(gateLv,tier.recommendedLevel)]]:[['gate',gateLv],['ready',Math.max(gateLv,tier.recommendedLevel)]])){
  let base,offset=0;
  for(;tier.rank+offset>=1;offset--){
    try{base=fixture(data,{star:tier.rank,stage:3,lv,ap:apByLevel[lv],offset,rarities:prepared?[[3,70],[4,30]]:[[2,100]],enh:prepared?[5]:[3],useful:prepared?1:.7},{supplies:'starter-budget'}).game;break;}catch(e){if(tier.rank+offset===1)throw e;}
  }
  assert(base);
  for(const encounter of (prepared?['trial']:['world','trial'])){
    let wins=0,questions=0,timeouts=0;
    for(let k=0;k<n;k++){
      const g=structuredClone(base),seed=seedFor('inheritance-timing',tier.rank,phase,k);
      const enemies=encounter==='world'?makeEncounter(data,site.id,site.battles,()=>.5,{boss:true}):[makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
      globalThis.__championMemo=true;
      const b=createBattle(data,g,{enemies,seed,canFlee:true,horizonMpBudget:horizonAllowance(data,g)??null});
      const r=runBattle(data,g,b,seed,1,'standard',{maxQuestions:240});globalThis.__championMemo=false;
      wins+=+(r.outcome==='win');timeouts+=+(r.outcome==='timeout');questions+=r.questions;
    }
    console.log(JSON.stringify({star:tier.rank,phase,lv,gearStar:tier.rank+offset,encounter,n,wins,timeouts,meanQuestions:Math.round(questions/n*10)/10}));
  }
}
