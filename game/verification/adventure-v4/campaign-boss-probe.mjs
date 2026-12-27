// Isolated boss comparison from a legitimately earned town checkpoint.
// Does NOT settle rewards, alter campaign saves, or represent a full route.
// Same level/job/AP/gear IDs/rarity/enhancement, full town recovery, fixed
// boss formation and seeded answers. Old/new rolls replace only V4 common
// rolls on non-unique equipment; actual earned gear is a separate baseline.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {formations,prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle} from '../../js/battle.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {maxHp,maxMp,gearDef,computeStats} from '../../js/character.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rollSet} from '../../js/enchantment-roll.js';
import {AFFIX_V2} from '../../js/affix-rulebook-v2.js';
import {rollCommonAffixesV4,dungeonProfileV4,isAffixV4Gear} from '../../js/affix-design-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';

const [file,site='map2_windward_trail',drawCount='2']=process.argv.slice(2);
const saved=JSON.parse(readFileSync(file,'utf8'));
const old=liveStats(await loadLiveData({adventureV4:false})),v4=liveStats(await loadLiveData({adventureV4:false}));
v4.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(v4);
const node=old.worldRoutes.nodes.find(n=>n.id===site);assert(node);
const draws=Number(drawCount),row=formations(old,node,1,917).boss[0];assert(row,'boss formation missing');
for(let i=0;i<draws;i++){
 const seed=seedFor('campaign-boss-probe',site,saved.trip,i);
 for(const mode of ['earned','old-affixes','v4-affixes']){
  const d=mode==='old-affixes'?old:v4,g=structuredClone(saved.game);let rerolled=0;
  if(mode!=='earned')for(const [j,m] of g.party.entries())for(const [slot,gear] of Object.entries(m.equip)){
   if(!isAffixV4Gear(gear)||Object.values(gear.affixOrigins??{}).some(x=>x!=='common'))continue;
   const def=definitionForInstance(old,gear),rng=rngFor(seedFor(seed,j,slot));
   if(mode==='old-affixes'){
    const out=rollSet(old,def,'common',rng,{generation:AFFIX_V2,craftSlots:Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity)),mul:old.balance.loot_refresh.affixMultiplier,source:'drop',captureQuality:true});
    Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:out.context,affixPositions:out.positions});
   }else{
    const out=rollCommonAffixesV4(def,gear.rarity,rng,{profile:dungeonProfileV4(site)});
    Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:{source:'drop',designVersion:4}});delete gear.affixPositions;
   }
   rerolled++;
  }
  recoverTownParty(d,g);
  // Use real town recovery, with the actual acquired consumable inventories.
  const stats=g.party.map(m=>({job:m.job,lv:m.lv,hp:maxHp(d,m),mp:maxMp(d,m),def:computeStats(d,m).def,res:computeStats(d,m).res,weapon:gearDef(d,m.equip.weapon)?.star??0}));
  const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(row.foes,{...activeWorldEnemyCombatRules(d),dungeonId:site,floor:row.floor}),seed,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
  const enemies=b.enemies.map(e=>({id:e.monsterId,hp:e.hp,str:e.str,mag:e.mag,def:e.def,res:e.res,gearGapStar:e.gearGapStar}));
  const result=runBattle(d,g,b,seed,saved.accuracy,'standard',{maxQuestions:180,priorityDiagnostic:{guardOnVisibleWarning:true}});
  console.log(JSON.stringify({site,trip:saved.trip,accuracy:saved.accuracy,seed,mode,rerolled,stats,enemies,outcome:result.outcome,questions:result.questions,correct:result.correct,endingKnockouts:result.endingKnockouts,hpRemainingPct:result.hpRemainingPct,mpRemainingPct:result.mpRemainingPct,enemyRemaining:b.enemies.map(e=>({id:e.monsterId,hp:e.hp})),lastLog:b.log.slice(-8)}));
 }
}
