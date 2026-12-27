// Actual engine paired battle checks. Fixed level/AP/gear identity and rarity;
// native random affixes, identical enemy formation/seed; no claimed organic progression.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,formations,prepareBenchmarkEnemies,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {createBattle,battleRewards,finishBattle} from '../../js/battle.js';
import {activeWorldEnemyCombatRules,recoverAfterBattle} from '../../js/dungeon.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {maxHp,maxMp,gainXp} from '../../js/character.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rollSet} from '../../js/enchantment-roll.js';
import {AFFIX_V2} from '../../js/affix-rulebook-v2.js';
import {rollCommonAffixesV4,dungeonProfileV4} from '../../js/affix-design-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {adventureCombatEntryV4,adventureCombatBuffsV4} from '../../js/adventure-effects-v4.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';
import {gainAp} from '../../js/ap.js';
import {makeEncounter} from '../../js/encounter.js';
import {recordExpeditionBossXpWins} from '../../js/expedition-experience.js';
const old=liveStats(await loadLiveData({adventureV4:false})), v4=liveStats(await loadLiveData({adventureV4:false}));
v4.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(v4);
spec.jobs=defaultPartySpecs(old).map(m=>m.job);
const cfg={S1:{stage:1,rarities:[[0,100]],enh:[0],useful:0},S2:{stage:2,rarities:[[2,100]],enh:[3],useful:.7},S3:{stage:3,rarities:[[3,70],[4,30]],enh:[5],useful:1}};
function makeGearSet(g,node,mode,seed){
 const d=mode==='old'?old:v4;
 for(const [i,m] of g.party.entries()){
  for(const [slot,gear] of Object.entries(m.equip)){
   if(!gear)continue;
   const def=definitionForInstance(old,gear), rng=rngFor(seedFor(seed,i,slot));
   if(mode==='old'){
    const out=rollSet(old,def,'common',rng,{generation:AFFIX_V2,craftSlots:RARITY_FIRST_IDS.indexOf(gear.rarity),
     mul:old.balance.loot_refresh.affixMultiplier,source:'drop',captureQuality:true});
    Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:out.context,affixPositions:out.positions});
   }else{
    const out=rollCommonAffixesV4(def,gear.rarity,rng,{profile:dungeonProfileV4(node.id)});
    Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:{source:'drop',designVersion:4}});
    delete gear.affixPositions;
   }
  }
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
 }
 return g;
}
for(const star of process.argv.slice(2).map(Number)){
 const lv=(star-1)*10+5, nodes=old.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.level-b.level||a.id.localeCompare(b.id));
 // Representative low/middle-high level sites with actual battles; not all 123 sites for combat.
 const picked=[nodes[Math.floor(nodes.length/2)],nodes[Math.max(0,nodes.length-2)]].filter((n,i,a)=>a.indexOf(n)===i);
 if(process.env.ROUTE==='1'){
  const node=picked[0], {game}=fixture(old,{star,lv,ap:apByLevel[Math.min(lv,70)],offset:0,...cfg.S2},{supplies:'shop'});
  const rows=old.dungeonFloors.filter(x=>x.dungeonId===node.id).sort((a,b)=>a.floor-b.floor);
  for(const mode of ['old','new']){
   const d=mode==='old'?old:v4, seed=process.env.ROUTE_SEED?seedFor('v4-route',node.id,process.env.ROUTE_SEED):seedFor('v4-route',node.id), rng=rngFor(seed);
   let g=makeGearSet(structuredClone(game),node,mode,seed),q=0,wins=0,battles=0,items=0,loss=false;
   const stock={...g.items};
   for(const row of rows){
    for(let j=0;j<row.battles;j++){
     if(battles){const cost=emptyCost();useInterBattleItems(d,g,'standard',cost,maxHp);prepareNextBattle(d,g);}
     const foes=makeEncounter(d,node.id,row.floor,rng,{boss:Boolean(row.lastBattleIsBoss&&j===row.battles-1)});
     const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(foes,{...activeWorldEnemyCombatRules(d),dungeonId:node.id,floor:row.floor}),seed:seedFor(seed,row.floor,j),firstBattle:!battles,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
     globalThis.__championMemo=true;const r=runBattle(d,g,b,seedFor(seed,row.floor,j),1,'standard',{maxQuestions:240});globalThis.__championMemo=false;
     q+=r.questions;battles++;
     if(r.outcome!=='win'){loss=true;break;}
     wins++;finishBattle(d,g,b);const rewards=battleRewards(d,g,b,{dungeonId:node.id});
     g.party.forEach((m,k)=>{gainXp(d,m,rewards.xp[k]);gainAp(d,m,rewards.ap[k]);});
     recordExpeditionBossXpWins(d,g,node.id,b.enemies);recoverAfterBattle(d,g);
     g=structuredClone(g);
    }
    if(loss)break;
   }
   items=Object.entries(stock).reduce((a,[k,v])=>a+Math.max(0,v-(g.items[k]??0)),0);
   console.log(JSON.stringify({star,site:node.id,mode,stage:'S2',seedTag:process.env.ROUTE_SEED??'base',clear:!loss,battles,wins,q,items}));
  }
  continue;
 }
 for(const [stage,profile] of Object.entries(cfg)){
  const {game}=fixture(old,{star,lv,ap:apByLevel[Math.min(lv,70)],offset:0,...profile},{supplies:'starter-budget'});
  for(const node of picked){
   const pools=formations(old,node,2,82792);
   for(const role of ['normal','strong','boss']){
    const rows=pools[role].slice(0,Number(process.env.DRAWS??1));
    for(const [i,row] of rows.entries()){
     const seed=seedFor('v4-combat',node.id,stage,role,i);
     for(const mode of ['old','new','offense']){
      if(mode==='offense'&&stage!=='S2')continue;
      const d=mode==='old'?old:v4,g=makeGearSet(structuredClone(game),node,mode,seed);
      const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(row.foes,{...activeWorldEnemyCombatRules(d),dungeonId:node.id,floor:row.floor}),seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
      if(mode==='offense')b.incenseBuffs=Object.fromEntries(adventureCombatBuffsV4(adventureCombatEntryV4({key:'offense',target:'physical'},star)));
      globalThis.__championMemo=true;
      const r=runBattle(d,g,b,seed,1,'standard',{maxQuestions:240});
      globalThis.__championMemo=false;
      console.log(JSON.stringify({star,lv,site:node.id,stage,role,i,mode,outcome:r.outcome,q:r.questions,hp:r.hpRemainingPct,mp:r.mpRemainingPct,ko:r.endingKnockouts,items:r.itemsUsed}));
     }
    }
   }
  }
 }
}
