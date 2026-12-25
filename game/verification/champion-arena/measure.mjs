// Spoiler-free report: never print enemy names, art, skill or stat parameters.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {createBattle,makeEnemy} from '../../js/battle.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {CHAMPION_TIERS} from '../../js/arena-champions.js';
const data=await loadLiveData();
const partyMode=process.env.PARTY??'default';
assert(['default','alternate'].includes(partyMode));
spec.jobs=partyMode==='alternate'?['warrior','knight','monk','hunter','white_mage','bard']:defaultPartySpecs(data).map(m=>m.job);
const stars=(process.argv[2]??'1-12');
const starList=stars.includes('-')?Array.from({length:Number(stars.split('-')[1])-Number(stars.split('-')[0])+1},(_,i)=>Number(stars.split('-')[0])+i):stars.split(',').map(Number);
const count=Number(process.argv[3]??12),seed=Number(process.argv[4]??61225);
const stages=[
  {name:'entry',stage:1,rarities:[[0,100]],enh:[0],useful:0,policy:'standard',target:[0,5]},
  {name:'standard',stage:2,rarities:[[1,100]],enh:[1],useful:.5,policy:'standard',target:[5,15]},
  {name:'strengthened',stage:3,rarities:[[2,100]],enh:[3],useful:.7,policy:'standard',target:[20,40]},
  {name:'enchanted',stage:4,rarities:[[3,70],[4,30]],enh:[5],useful:1,policy:'standard',target:[50,70]},
  {name:'optimized',stage:4,rarities:[[4,50],[5,50]],enh:[7,10],useful:1,policy:'expert',target:[80,95]}
];
const selected=process.env.STAGES?.split(',')??stages.map(s=>s.name);
// The report exposes only whether the authored signature was exercised, not its mechanics.
const signatureKeys=[
  ['focus'],['spread'],['mark','follow'],['stance','quick'],['shield'],['charge'],
  ['execute'],['heal'],['drain'],['tempo','deadline'],['physical','magic','final','finalmagic'],
  ['trial1','trial2','trial3','end'],
];
const observe=process.env.OBSERVE==='1';
assert(!observe||globalThis.__championObservationHook,'OBSERVE requires --import champion-arena/memoize.mjs');
const policyOverride=process.env.POLICY;
assert(!policyOverride||['standard','expert'].includes(policyOverride));
for(const star of starList){
  const tier=CHAMPION_TIERS[star-1];assert(tier);
  const lv=tier.recommendedLevel;
  // Earned AP median measured through Lv70; do not extrapolate undiscovered AP.
  const ap=apByLevel[Math.min(lv,apByLevel.length-1)];
  const candidates=JSON.parse(process.env.CANDIDATES??'[[1,1]]');
  for(const stage of stages.filter(s=>selected.includes(s.name))){
    const {game}=fixture(data,{...stage,star,lv,ap,offset:0},{supplies:'starter-budget'});
    for(const [scale,attack] of candidates){
    let wins=0,timeouts=0,questions=0,rounds=0,signatureBattles=0,completeSignatureBattles=0;
    for(let i=0;i<count;i++){
      const rng=seedFor('champion-arena',seed,star,stage.name,i);
      const g=structuredClone(game);
      const foe=makeEnemy(data,tier.enemyId,{lv,boss:true});
      foe.baseStats.hp=foe.hp=foe.maxHp=Math.round(foe.maxHp*scale);foe.baseStats.str=foe.str=Math.round(foe.str*attack);foe.baseStats.mag=foe.mag=Math.round(foe.mag*attack);
      const used=new Set();
      if(observe)globalThis.__championObserver=(enemy,skill)=>{if(enemy.monsterId===tier.enemyId)used.add(skill.id)};
      globalThis.__championMemo=true;
      const b=createBattle(data,g,{enemies:[foe],seed:rng,canFlee:true,horizonMpBudget:horizonAllowance(data,g)??null});
      const r=runBattle(data,g,b,rng,1,policyOverride??stage.policy,{maxQuestions:240});
      globalThis.__championMemo=false;
      delete globalThis.__championObserver;
      if(observe){
        const signatures=signatureKeys[star-1].map(k=>tier.enemyId+'_'+k);
        if(signatures.some(k=>used.has(k)))signatureBattles++;
        if(signatures.every(k=>used.has(k)))completeSignatureBattles++;
      }
      assert.equal(r.questions,r.correct);
      wins+=Number(r.outcome==='win');timeouts+=Number(r.outcome==='timeout');questions+=r.questions;rounds+=b.round;
    }
    console.log(JSON.stringify({star,stage:stage.name,n:count,wins,timeouts,questions:Math.round(questions/count*10)/10,rounds:Math.round(rounds/count*10)/10,target:stage.target,...(partyMode!=='default'?{partyMode}:{}),...(policyOverride?{policy:policyOverride}:{}),...(observe?{signatureBattles,completeSignatureBattles}:{}),...(candidates.length>1?{candidate:[scale,attack]}:{})}));
    }
  }
}
