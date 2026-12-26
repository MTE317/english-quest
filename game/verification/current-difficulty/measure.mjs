// Current release STEP6: seeded combat and finite-stock consecutive floor checks.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture, formations, prepareBenchmarkEnemies, spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules,recoverAfterBattle} from '../../js/dungeon.js';
import {createBattle,makeEnemy,battleRewards,finishBattle} from '../../js/battle.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {maxHp,maxMp,gainXp} from '../../js/character.js';
import {gainAp} from '../../js/ap.js';
import {makeEncounter} from '../../js/encounter.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {recordExpeditionBossXpWins} from '../../js/expedition-experience.js';
import {CHAMPION_TIERS} from '../../js/arena-champions.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';

const mode=process.env.MODE??'field', draws=+(process.env.DRAWS??2), stars=process.argv.slice(2).map(Number);
assert.ok(stars.length && stars.every(s=>Number.isInteger(s)&&s>=1&&s<=12));
assert.ok(Number.isSafeInteger(draws)&&draws>0);
const d=liveStats(await loadLiveData()),rules=activeWorldEnemyCombatRules(d);
spec.jobs=defaultPartySpecs(d).map(m=>m.job);
const sites=process.env.SITES ? new Set(process.env.SITES.split(',')) : null;
const stageCfg={
 S1:{stage:1,rarities:[[0,100]],enh:[0],useful:0},S2:{stage:2,rarities:[[2,100]],enh:[3],useful:.7},S3:{stage:3,rarities:[[3,70],[4,30]],enh:[5],useful:1},
 gap1:{stage:2,rarities:[[2,100]],enh:[3],useful:.7},gap2:{stage:2,rarities:[[2,100]],enh:[3],useful:.7},
 skip2:{stage:2,rarities:[[2,100]],enh:[3],useful:.7},entry:{stage:2,rarities:[[2,100]],enh:[3],useful:.7}
};
const stageNames=['field','capboss'].includes(mode)?['S2']:mode==='gap'?['gap1','gap2','entry']:mode==='skip'?['skip2']:mode==='entryxp'?['entry']:mode==='arena'?['S2','S3']:['S2'];
const setups=new Map();
function setup(star,stage,lv){
 const gap=['gap2','skip2'].includes(stage)?2:stage==='gap1'||stage==='entry'?1:0;
 const gear=Math.max(1,star-gap),key=[star,stage,lv].join('/');
 if(!setups.has(key)){
  const {game,snapshot}=fixture(d,{star,lv,ap:apByLevel[Math.min(lv,70)],offset:gear-star,...stageCfg[stage]},{supplies:mode.startsWith('route')?'shop':'starter-budget'});
  for(const m of snapshot)for(const s of ['weapon','body','head','arm'])assert.equal(m.gear[s]?.star,gear,key+' '+m.job+' '+s);
  assert.equal(game.party.length,6);
  setups.set(key,game);
 }
 return structuredClone(setups.get(key));
}
function fight(g, foes, node, floor, seed, first=true){
 const combat=node?{...rules,dungeonId:node.id,floor}:null;
 globalThis.__championMemo=true;
 const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(foes,combat),seed,firstBattle:first,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
 const r=runBattle(d,g,b,seed,1,'standard',{maxQuestions:240});
 globalThis.__championMemo=false;
 assert.equal(r.questions,r.correct);
 return {r,b};
}
function output(obj){console.log(JSON.stringify(obj));}
function pack(r){return {outcome:r.outcome,q:r.questions,rounds:r.rounds,hp:r.hpRemainingPct,mp:r.mpRemainingPct,ko:r.endingKnockouts,items:r.itemsUsed,blocked:r.blocked};}
const roleOrder=['normal','strong','midboss','boss','bounty'];
const getRole=foes=>roleOrder[Math.max(...foes.map(e=>roleOrder.indexOf(currentEncounterRole(d,e))))];
for(const star of stars){
 const lv=(star-1)*10+5;
 const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star&&(!sites||sites.has(n.id))).sort((a,b)=>a.level-b.level||a.id.localeCompare(b.id));
 if(mode==='arena'){
  for(const tier of [CHAMPION_TIERS[star-1], JOB_ARENA_TIERS.find(x=>x.rank===star)].filter(Boolean))
   for(const stage of stageNames)for(let i=0;i<draws;i++){
    const l=tier.recommendedLevel,seed=seedFor('step6arena',star,tier.id,i);
    const g=setup(star,stage,l),foes=[makeEnemy(d,tier.enemyId,{lv:l,boss:true})];
    const {r}=fight(g,foes,null,0,seed);
    output({star,stage,lv:l,site:tier.id,role:tier.id.includes('champion')?'champion':'job-arena',...pack(r)});
   }
  continue;
 }
 if(mode.startsWith('route')){
  const stage=mode==='routeS3'?'S3':mode==='routeS1'?'S1':mode==='routeentry'?'entry':'S2';
  const startLv=stage==='entry'?Math.max(1,(star-1)*10):lv;
  if(stage==='entry'&&star===1)continue;
  for(const node of nodes)for(let i=0;i<draws;i++){
   let g=setup(star,stage,startLv),seed=seedFor('step6route',node.id,i),rng=rngFor(seed),q=0,counts=0,wins=0,items=0,mp=null,hp=null,bossEntry=null,timeout=0;
   const rows=d.dungeonFloors.filter(x=>x.dungeonId===node.id);
   const stock={...g.items};
   let failed=false;
   for(const row of rows){
    for(let j=0;j<row.battles;j++){
     if(counts){const cost=emptyCost();useInterBattleItems(d,g,'standard',cost,maxHp);items+=cost.itemsUsed;prepareNextBattle(d,g);}
     const foes=makeEncounter(d,node.id,row.floor,rng,{boss:Boolean(row.lastBattleIsBoss&&j===row.battles-1)});
     const role=getRole(foes);
     if(['boss','midboss'].includes(role)&&bossEntry===null)bossEntry=g.party.reduce((a,m)=>a+m.mp,0)/g.party.reduce((a,m)=>a+maxMp(d,m),0)*100;
     const {r,b}=fight(g,foes,node,row.floor,seedFor(seed,row.floor,j),!counts);
     counts++;q+=r.questions;items+=r.itemsUsed;hp=r.hpRemainingPct;mp=r.mpRemainingPct;timeout+=Number(r.outcome==='timeout');
     if(r.outcome!=='win'){failed=true;break;}
     wins++;finishBattle(d,g,b);const rewards=battleRewards(d,g,b,{dungeonId:node.id});
     g.party.forEach((m,k)=>{gainXp(d,m,rewards.xp[k]);gainAp(d,m,rewards.ap[k])});recordExpeditionBossXpWins(d,g,node.id,b.enemies);recoverAfterBattle(d,g);
     g=structuredClone(g);
    }
    if(failed)break;
   }
   items=Object.entries(stock).reduce((a,[k,v])=>a+Math.max(0,v-(g.items[k]??0)),0);
   output({star,stage,lv:startLv,site:node.id,region:node.region,battles:counts,wins,clear:!failed,q,items,hp,mp,bossEntry,timeout});
  }
  continue;
 }
 for(const node of nodes){
  const pools=formations(d,node,draws,+(process.env.SALT??83189));
  for(const [role,entries] of Object.entries(pools)){
   if(mode==='gap'&&!['normal','strong','boss','bounty'].includes(role))continue;
   if(mode==='capboss'&&role!=='boss')continue;
   if(mode==='skip'&&(star<3||!['normal','strong'].includes(role)))continue;
   if(mode==='entryxp'&&(star<2||!['normal','strong'].includes(role)))continue;
   for(const row of entries){
    const actual=getRole(row.foes);assert.equal(role,actual,node.id);
    for(const stage of stageNames){
     if(mode==='gap'&&(star===1||stage==='gap2'&&star<3||stage==='entry'&&role!=='normal'))continue;
     const l=mode==='capboss'?star*10:stage==='entry'?Math.max(1,(star-1)*10):stage==='skip2'?Math.max(1,(star-2)*10):lv;
     const g=setup(star,stage,l),seed=seedFor('step6field',node.id,row.seed);
     const {r,b}=fight(g,row.foes,node,row.floor,seed);
     const re=r.outcome==='win'?battleRewards(d,g,b,{dungeonId:node.id}):null;
     const xp=re?re.xp.reduce((a,x)=>a+x,0)/re.xp.length:0,ap=re?re.ap.reduce((a,x)=>a+x,0)/re.ap.length:0;
     output({xp,ap,star,stage,lv:l,site:node.id,region:node.region,role,floor:row.floor,enemyLv:Math.max(...row.foes.map(e=>e.lv)),enemyN:row.foes.length,...pack(r)});
    }
   }
  }
 }
}
