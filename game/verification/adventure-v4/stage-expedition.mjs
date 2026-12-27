// Controlled star-specific native expeditions. Explicit starting fixtures,
// not organic progression: legal same-tier S2/S3 kit, defined budget, and
// access to exactly the test dungeon. All shop, effect and loot settlements
// are real. A timeout is reported (not converted into a clear or defeat).
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,isBossBattle,updateAdventureCombatV4} from '../../js/dungeon.js';
import {worldDataForRun} from '../../js/world-journey.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {maxHp,maxMp} from '../../js/character.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {rollSet} from '../../js/enchantment-roll.js';
import {AFFIX_V2} from '../../js/affix-rulebook-v2.js';
import {rollCommonAffixesV4,dungeonProfileV4} from '../../js/affix-design-v4.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {adventureContextV4,quoteAdventureEffectsV4,adventureBand,starLuckCrystalId} from '../../js/adventure-effects-v4.js';
import {ADVENTURE_DESIGN_V4} from '../../js/adventure-design-v4-data.js';
import {essenceGrade,essenceGradeId} from '../../js/essence-grades.js';
import {itemShopStock,buyItem} from '../../js/town.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';

const old=liveStats(await loadLiveData({adventureV4:false})), v4=liveStats(await loadLiveData({adventureV4:false}));
v4.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(v4);
spec.jobs=defaultPartySpecs(old).map(m=>m.job);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const goldPerClear=[1314,3078,6055,12542,20031,31487,50459,74361,111486,184975,221779,429122];
const modes=(process.env.STAGE_MODES??'old:90,new:90,support:80,support:100').split(',');
const stage=Number(process.env.STAGE_GEAR??2);
const seedTag=process.env.STAGE_SEED??'a';
for(const star of process.argv.slice(2).map(Number)){
 const nodes=old.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.level-b.level||a.id.localeCompare(b.id));
 const node=nodes[Math.floor(nodes.length/2)],stone=old.worldRoutes.stones.find(x=>x.region===(node.region??1));
 const lv=Math.min(120,Math.max((star-1)*10+5,node.level));
 const {game:base}=fixture(old,{star,lv,ap:apByLevel[Math.min(lv,70)],offset:0,stage,rarities:stage===3?[[3,70],[4,30]]:[[2,100]],enh:stage===3?[5]:[3],useful:.7},{supplies:'starter'});
 // Defined budget is twice the earlier measured average unboosted clear G,
 // floor 10,000. Shop purchase is charged. Material budget is conditional
 // fixture stock; none counts as earned reward.
 const gold=Math.max(10000,Math.ceil(goldPerClear[star-1]*2/100)*100);
 const seed=seedFor('v4-stage-expedition',node.id,seedTag,stage);
 for(const entry of modes){
  const [mode,acc]=entry.split(':'),accuracy=Number(acc)/100,d=mode==='old'?old:v4;
  const g=structuredClone(base);g.gold=gold;g.items={};
  g.storage.materials={};g.storage.gear=[];
  g.worldJourney.stones=[...new Set([...g.worldJourney.stones,stone.id])];
  g.worldJourney.seen=[...new Set([...g.worldJourney.seen,node.key])];
  if(mode!=='old')g.adventureDesignVersion=4;
  for(const [i,m] of g.party.entries()){
   for(const [slot,gear] of Object.entries(m.equip)){
    if(!gear)continue;
    const def=definitionForInstance(old,gear),rng=rngFor(seedFor(seed,i,slot));
    if(mode==='old'){
     const out=rollSet(old,def,'common',rng,{generation:AFFIX_V2,craftSlots:Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity)),mul:old.balance.loot_refresh.affixMultiplier,source:'drop',captureQuality:true});
     Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:out.context,affixPositions:out.positions});
    }else{
     const out=rollCommonAffixesV4(def,gear.rarity,rng,{profile:dungeonProfileV4(node.id)});
     Object.assign(gear,{affixes:out.affixes,affixOrigins:out.origins,affixContext:{source:'drop',designVersion:4}});delete gear.affixPositions;
    }
   }
  }
  recoverTownParty(d,g);
  const stock=itemShopStock(d,g);
  for(const [effect,want] of [['heal_hp',6],['heal_mp',6],['revive_pct',2]]){
   const choices=stock.filter(x=>x.item.effect===effect||x.item.effect===effect+'_pct').sort((a,b)=>b.item.value-a.item.value||a.price-b.price);
   const best=choices.find(x=>x.price<=gold*.15);if(best){const n=Math.min(want,Math.floor(Math.max(0,g.gold-gold*.45)/best.price));if(n>0)buyItem(d,g,best.item.id,n);}
  }
  const shopG=gold-g.gold;
  let selection=[],quote=null;
  if(mode==='support'){
   // Test both direct combat and equipment filtering in the same paid run.
   // Fixture contains enough band-appropriate stock for two offense buys and
   // one search. No rarity effect on an unvisited first-clear scenario.
   g.storage.materials['mana_star_'+star]=12;
   for(const family of Object.keys(ADVENTURE_DESIGN_V4.essenceNames))g.storage.materials[essenceGradeId(family,essenceGrade(star))]=2;
   selection=[{key:'offense',target:'physical'},{key:'search',target:{category:'weapon'}}];
  }
  const beforeMat={...g.storage.materials},beforeGear=g.storage.gear.length;
  if(mode!=='old')quote=quoteAdventureEffectsV4(g,adventureContextV4(d,g,node.id),selection);
  const session=new GameSession({storage:new Storage(),now:()=>1700000000000});session.startNew(g);
  startRun(d,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,...(mode==='old'?{}:{adventureSelection:selection,adventureQuote:quote})});
  let outcome='incomplete',battles=0,wins=0,q=0,correct=0,lootG=0,fieldG=0,items=0; const battleLog=[];
  while(session.run){
   const r=session.run;
   if(r.state==='cleared'){returnToTown(d,session);outcome='clear';break;}
   if(r.state==='loot'){flushPendingLoot(d,session);continue;}
   if(r.state==='return_point'){continueRun(session);continue;}
   if(r.state==='bounty_choice'){chooseWorldBounty(d,session,'skip',r.bountyEncounter.instanceId);continue;}
   assert.equal(r.state,'ready');
   if(!r.battle){
    if(battles){
     if(isBossBattle(d,r))autoRecover(d,session.game,{maxSteps:12,useItems:true});
     useInterBattleItems(d,session.game,'standard',emptyCost(),maxHp);prepareNextBattle(d,session.game);
    }
    if(mode==='support'&&isBossBattle(d,r)&&!Object.values(r.incense??{}).some(x=>x.battles>0&&x.key.startsWith('odmg:'))){
     const slot=['combat','combat2','combat3'].find(k=>!r.adventureLockedSlotsV4?.includes(k)&&!(r.incense?.[k]?.battles>0));
     if(slot)try{const e={key:'offense',target:'physical'},offer=quoteAdventureEffectsV4(session.game,adventureContextV4(d,session.game,r.dungeonId),[e]);
      if(offer.gold<=Math.max(0,r.snapshot.gold-(r.adventurePaidV4?.gold??0))){updateAdventureCombatV4(d,session,slot,e,offer);fieldG+=offer.gold;}
     }catch(e){if(!/不足/.test(e.message))throw e;}
    }
    startNextBattle(d,session);
   }
   if(session.run.state==='bounty_choice')continue;
   const b=session.run.battle,bd=worldDataForRun(d,session.run);
   const result=runBattle(bd,session.game,b,seedFor(seed,battles,b.enemies.map(e=>e.monsterId).join(',')),accuracy,'standard',{maxQuestions:240,priorityDiagnostic:{guardOnVisibleWarning:true}});
   battles++;q+=result.questions;correct+=result.correct;items+=result.itemsUsed;
   battleLog.push({boss:b.enemies.some(e=>e.boss),outcome:result.outcome,q:result.questions,hp:result.hpRemainingPct,mp:result.mpRemainingPct,ko:result.endingKnockouts});
   if(result.outcome==='timeout'){outcome='timeout';break;}
   const settled=afterBattle(d,session);
   if(result.outcome!=='win'){outcome=result.outcome;break;}
   wins++;lootG+=settled.loot?.gold??0;
   if(session.run?.pendingLoot?.length)flushPendingLoot(d,session);
  }
  const final=session.game;
  const delta=Object.fromEntries([...new Set([...Object.keys(beforeMat),...Object.keys(final.storage.materials)])].map(k=>[k,(final.storage.materials[k]??0)-(beforeMat[k]??0)]).filter(([,n])=>n));
  const banked=outcome==='timeout'?null:final.gold;
  console.log(JSON.stringify({star,site:node.id,lv,stage,seedTag,mode,accuracy,outcome,battles,wins,q,correct,initialGold:gold,shopG,departureG:quote?.gold??0,fieldG,lootG,bankedGold:banked,netG:banked===null?null:banked-gold,bankedGear:outcome==='timeout'?null:final.storage.gear.length-beforeGear,materials:outcome==='timeout'?null:delta,items,battleLog}));
 }
}
