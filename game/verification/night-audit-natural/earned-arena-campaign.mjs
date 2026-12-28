// Reproducible organic campaign: real game session, discovery, battle, reward,
// settlement, earned AP, purchased consumables and stock-only gear operations.
// No level, gear, unlock or material injection. Policy is deterministic and
// imperfect, not an optimal playthrough. Optional job changes are performed
// by the separate native job probe before resuming the saved campaign.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync,renameSync} from 'node:fs';
import {loadLiveData,loadLiveLearning} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems,isBossBattle,updateAdventureCombatV4} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {materialAActive} from '../../js/material-economy-a.js';
import {SingleWriterLearningStore} from '../step8-natural/single-writer.mjs';
import {Scheduler} from '../../js/srs.js';
import {QuestionPicker} from '../../js/picker.js';
import {gearDef,canEquip,equipFromStorage,equipRecommended,maxHp,equipmentRequiredLevel} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {enhanceQuote,enhance,dismantle} from '../../js/workshop.js';
import {buyItem,itemShopStock,sellGear} from '../../js/town.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {buyGuildHabitat,habitatPrice,hasGuildHabitat} from '../../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../../js/guild-habitat-rewards.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from './replay-combat.mjs';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,arenaCleared,settleJobArenaVictory} from '../../js/arena-jobs.js';
import {arenaReviewWords} from '../../js/study.js';
import {applyEnemyConcepts,activeEnemyConceptRevision} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {partyCanAct} from '../../js/character.js';
import {createBattle,makeEnemy,finishBattle} from '../../js/battle.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {availableJobs,changeJobAndRecommend,learnedSkillLevel,equipBlock,equipSkill,unequipSkill,usedCapacity,capacity} from '../../js/growth.js';

const d=await loadLiveData();
assert(materialAActive(d));
assert(d.worldDiscovery);
const lex=(await loadLiveLearning()).lexicon;
const scheduler=new Scheduler(JSON.parse(readFileSync(new URL('../../../data/srs.json',import.meta.url),'utf8')));
const SHA=process.env.BASE_SHA??'e0b3ab77a3144aa5bc10478431086e456a0f8592';
const accuracy=Number(process.argv[2]??1), seedTag=process.argv[3]??'a';
const limit=Number(process.env.MAX_TRIPS??220), checkpoint=process.env.CHECKPOINT;
// Public A has no mana; historical reserve policy is not accepted.
const policy='baseline';
const tactics=process.env.CAMPAIGN_TACTICS??'standard';
assert(['standard','adaptive','prepared','scout'].includes(tactics));
const prepared=['prepared','scout'].includes(tactics);
const scout=tactics==='scout';
// Optional repeated scouting until the next-star weapon coverage is adequate.
// Default one trip retains the earlier verification policy.
const scoutLimit=Number(process.env.CAMPAIGN_SCOUT_LIMIT??1);
assert(Number.isSafeInteger(scoutLimit)&&scoutLimit>=1&&scoutLimit<=8);
const needsScout=(g,star)=>scout&&(totals.scoutsByStar?.[star]??0)<scoutLimit&&
  (scoutLimit===1||g.party.filter(m=>rank(m.equip.weapon)>=star).length<5);
const advancedTactics=tactics!=='standard';
// Stock-only faster heuristic for the long-running progression check. Prefer
// a farm at the highest cleared star, postpone advancing until its gear can
// be equipped, and avoid spending on low-value farming expeditions.
const progression=process.env.CAMPAIGN_PROGRESSION==='1';
const recommendationEvery=Number(process.env.CAMPAIGN_RECOMMEND_EVERY??1);
const earlyAdvanceMargin=Number(process.env.CAMPAIGN_EARLY_ADVANCE_MARGIN??0);
const repeatClearedRank=process.env.CAMPAIGN_REPEAT_CLEARED_RANK==='1';
const retryDecay=Number(process.env.CAMPAIGN_RETRY_DECAY??8);
assert(Number.isSafeInteger(retryDecay)&&retryDecay>=1);
assert(Number.isSafeInteger(earlyAdvanceMargin)&&earlyAdvanceMargin>=0&&earlyAdvanceMargin<=5);
assert(Number.isSafeInteger(recommendationEvery)&&recommendationEvery>=1);
const effectMode=process.env.EFFECTS??'standard';
const recoveryPolicy=process.env.RECOVERY_POLICY??'threshold';
const routePrep=process.env.ROUTE_PREP??'frontier';
const stopTarget=process.env.STOP_TARGET??'first-regional-12';
assert(['first-regional-12','map20-main'].includes(stopTarget));
assert(['frontier','prepared','progressive'].includes(routePrep));
assert(['threshold','native'].includes(recoveryPolicy));
assert(['standard','none'].includes(effectMode));
const profile=process.env.PROFILE??'standard';
const maxQuestionsPerBattle=Number(process.env.MAX_BATTLE_QUESTIONS??400);
const maxBattles=Number(process.env.MAX_BATTLES??5000);
const answerTotal=()=>totals.questions+(totals.arenaQuestions??0);
const learnClock=()=>Date.UTC(2026,0,1,3)+Math.floor(answerTotal()/180)*86400000+(answerTotal()%180)*30000;
assert(accuracy>0&&accuracy<=1&&Number.isInteger(limit)&&limit>0);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const saveStore=new Storage(),learnStorage=new Storage();
const session=new GameSession({storage:saveStore,now:()=>1700000000000});
let learnStore;
let discoveryProgress=null;const discoveryStallTrips=12;
let trip=0,losses={},cooldowns={},last={},jobProbe=null,branchLineage=null,totals={battles:0,wins:0,defeats:0,retreats:0,clears:0,questions:0,correct:0,lootGold:0,shop:0,enhance:0,effects:0,habitat:0,claims:0,sales:0,gearLoot:0,dismantled:0,enhancements:0,paidEffects:0,materialLoot:{},materialSpend:{},materialDelta:{},itemUse:{},effectCounts:{}};
if(checkpoint&&existsSync(checkpoint)){const saved=JSON.parse(readFileSync(checkpoint,'utf8'));assert.equal(saved.accuracy,accuracy);assert.equal(saved.seedTag,seedTag);({trip,losses,cooldowns,last,totals}=saved);jobProbe=saved.jobProbe??null;assert.equal(saved.baselineSHA,SHA);assert.equal(saved.effectMode,effectMode);assert.equal(saved.profile,profile);assert.equal(saved.recoveryPolicy??'threshold',recoveryPolicy);assert.equal(saved.routePrep??'frontier',routePrep);assert.equal(saved.stopTarget??'first-regional-12',stopTarget);branchLineage=saved.branchLineage??null;discoveryProgress=saved.discoveryProgress??null;
  if(saved.retryDecay!==undefined)assert.equal(saved.retryDecay,retryDecay);
  assert(session.startNew(saved.game));learnStorage.m=new Map(saved.learning);}

else if(process.env.ENDGAME_FROM){
 const source=JSON.parse(readFileSync(process.env.ENDGAME_FROM,'utf8'));
 assert.equal(source.baselineSHA,SHA);assert.equal(source.accuracy,accuracy);assert.equal(source.seedTag,seedTag);
 assert.equal(source.effectMode,effectMode);assert.equal(source.profile,profile);assert.equal(source.recoveryPolicy??'threshold',recoveryPolicy);
 assert.equal(source.routePrep??'frontier',routePrep);assert.equal(stopTarget,'map20-main');
 assert(d.worldRoutes.nodes.some(n=>n.rank===12&&n.fixedBattles?.[n.battles]?.boss&&source.game.cleared?.[n.id]>0));
 ({trip,losses,cooldowns,last,totals}=source);jobProbe=source.jobProbe??null;discoveryProgress=source.discoveryProgress??null;
 branchLineage={from:'native-1-a',sourceTrip:trip,sourceQuestions:totals.questions,sourcePolicy:'frontier',target:'map20-main'};
 assert(session.startNew(source.game));learnStorage.m=new Map(source.learning);
}
else if(process.env.BRANCH_FROM){
 const source=JSON.parse(readFileSync(process.env.BRANCH_FROM,'utf8'));
 assert.equal(source.baselineSHA,SHA);assert.equal(source.accuracy,accuracy);assert.equal(source.seedTag,seedTag);
 assert.equal(source.effectMode,effectMode);assert.equal(source.profile,profile);assert.equal(source.recoveryPolicy??'threshold',recoveryPolicy);
 assert.equal(source.routePrep,'prepared');assert.equal(routePrep,'progressive');
 ({trip,losses,cooldowns,last,totals}=source);jobProbe=source.jobProbe??null;discoveryProgress=source.discoveryProgress??null;
 branchLineage={from:'prepared-route-1-a',sourceTrip:trip,sourceQuestions:totals.questions,sourcePolicy:'prepared',recovery:'remote-947-capped-screening'};
 assert(session.startNew(source.game));learnStorage.m=new Map(source.learning);
}
else assert(session.startNew(createNewGame(d,defaultPartySpecs(d))));
// A branch from an older checkpoint must provide its actual raw trip prefix;
// no guessed history, artificially discovered route or resource changes.
if(!discoveryProgress&&trip>0){
 assert(process.env.CAMPAIGN_HISTORY,'previous trip history required for discovery-frontier fork');
 const rows=new Map();for(const line of readFileSync(process.env.CAMPAIGN_HISTORY,'utf8').split('\n')){
  if(!line.trim())continue;let r;try{r=JSON.parse(line);}catch{continue;}
  if(r.type==='trip'&&r.trip<=trip)rows.set(r.trip,r);
 }
 assert.equal(rows.size,trip);let previous={seen:0,regions:0,clear:0};
 for(const i of [...rows.keys()].sort((a,b)=>a-b)){
  const r=rows.get(i),next={seen:r.discovered,regions:r.regions,clear:r.reached};
  if(next.seen>previous.seen||next.regions>previous.regions||next.clear>previous.clear)discoveryProgress={...next,trip:i};
  previous=next;
 }
 assert(discoveryProgress&&Number.isFinite(discoveryProgress.trip));
}
learnStore=new SingleWriterLearningStore(learnStorage);
const totalLearning=()=>[...learnStore.daily.values()].reduce((n,x)=>n+x.answered,0);
assert.equal(totalLearning(),answerTotal());
const learned=()=>({introduced:learnStore.introducedIds().size,mastered:learnStore.everLearned.size,seen:learnStore.size});
function assertCurrent(g){
 assert.equal(g.adventureDesignVersion,4);assert.equal(g.materialCleanupVersion,2);
 assert.equal(g.worldJourney.discoveryVersion,1);assert.equal(g.party.length,6);
 assert(Number.isSafeInteger(g.gold)&&g.gold>=0);
 for(const [id,count] of Object.entries(g.storage.materials)){
  assert(!/^(mana_star_|essence_|enchant_powder)/.test(id),'retired material '+id);
  assert(Number.isSafeInteger(count)&&count>=0,id);
 }
 for(const m of g.party){assert(Number.isSafeInteger(m.ap)&&m.ap>=0); for(const item of Object.values(m.equip))if(item) assert(equipmentRequiredLevel(gearDef(d,item),d)<=m.lv);}
}
assertCurrent(session.game);
const add=(o,k,n)=>{o[k]=(o[k]??0)+n;};
const inc=(k,n)=>{totals[k]+=n;};
const diff=(before,after)=>{const result={};for(const k of new Set([...Object.keys(before),...Object.keys(after)])){const n=(after[k]??0)-(before[k]??0);if(n)result[k]=n;}return result;};
const materials=()=>({...session.game.storage.materials});
function recordSpend(before,after){for(const [k,n] of Object.entries(diff(before,after)))if(n<0)add(totals.materialSpend,k,-n);}
const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m){
 const p=pref[m.job]??['attack','heal','passive'];
 const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;}
}
const order=['weapon','body','offhand','head','arm','cloak','accessory1','accessory2'];
const preferredKind={warrior:'sword',knight:'spear',thief:'dagger',white_mage:'staff',bard:'instrument',black_mage:'tome'};
// A legitimate job probe can change the equipped weapon family. Keep that
// family legal for subsequent stock-only equipment policy and skill loadout.
for(const m of session.game.party)if(m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
const rank=gear=>gear?gearDef(d,gear).star:0;
function score(m,slot,gear){
 if(!gear)return 0;
 const def=gearDef(d,gear),ri=Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity));
 // Preserve starting weapon family so the learned loadout stays usable.
 if(slot==='weapon'&&def.kind!==preferredKind[m.job])return -Infinity;
 if(slot==='offhand'&&def.slot!=='shield')return -Infinity;
 const value=rank(gear)*100+ri*7+(gear.enh??0)*4;
 const bonus=Object.entries(gear.affixes??{}).reduce((n,[key,v])=>n+(['STR','MAG','MND','DEX','HP','DEF','RES','SPD','MP','CRT'].includes(key)?1:0)*Math.sqrt(Math.abs(Number(v)||0)),0);
 return value+bonus;
}
function equip(g){
 if(profile!=='beginner'&&trip%recommendationEvery===0){
  const maxClear=Math.max(1,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
  const targetStar=Math.min(12,maxClear+1);
  const armorWeight=m=>['body','head','arm'].reduce((n,slot)=>n+rank(m.equip[slot])*(slot==='body'?3:1),0);
  // The actual player-facing recommendation considers legal weight swaps,
  // role stats, passive/skill availability and the target-star gear gap.
  for(const m of [...g.party].sort((a,b)=>armorWeight(a)-armorWeight(b))){
   equipRecommended(d,g,m,{targetStar});
   if(m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
  }
  return;
 }
 // Stock-only deterministic greedy policy. All mutations use the public transaction.
 // Lower-ranked armor may be swapped out if it frees weight for a weapon later.
 for(const slot of order){
  for(const m of [...g.party].sort((a,b)=>score(a,slot,a.equip[slot])-score(b,slot,b.equip[slot]))){
   const cur=m.equip[slot], baseline=score(m,slot,cur);
   const candidates=g.storage.gear.filter(gear=>score(m,slot,gear)>baseline&&equipmentRequiredLevel(gearDef(d,gear),d)<=m.lv)
    .sort((a,b)=>score(m,slot,b)-score(m,slot,a)||String(a.uid).localeCompare(String(b.uid)));
   const pick=candidates.find(gear=>canEquip(d,m,slot,gear).ok);
   if(pick)equipFromStorage(d,g,m,slot,pick.uid);
  }
 }
}
function clearBag(g,star,rng){
 // Keep the best two future/alternative pieces per slot-kind-weight band.
 const groups=new Map();
 for(const gear of g.storage.gear){
  const def=gearDef(d,gear),key=[def.slot,def.kind,def.weightClass??def.armorType??def.armorWeight??'',def.star].join('/');
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(gear);
 }
 const kept=new Set();
 for(const group of groups.values()){
  group.sort((a,b)=>RARITY_FIRST_IDS.indexOf(b.rarity)-RARITY_FIRST_IDS.indexOf(a.rarity)||(b.enh??0)-(a.enh??0)||String(a.uid).localeCompare(String(b.uid)));
  const def=gearDef(d,group[0]);
  const useful=prepared||def.slot!=='weapon'||Object.values(preferredKind).includes(def.kind);
  for(const gear of group.slice(0,useful&&rank(group[0])>=Math.max(1,star-1)?1:0))kept.add(gear.uid);
 }
 for(const gear of [...g.storage.gear]){
  if(kept.has(gear.uid))continue;
  if(g.gold<(prepared?Math.max(5000,star*2300):Math.max(1500,star*1000))&&rng()<.6){const old=g.gold;sellGear(d,g,gear.uid);inc('sales',g.gold-old);}
  else {const before={...g.storage.materials};dismantle(d,g,gear,rng);inc('dismantled',1);for(const [id,n] of Object.entries(diff(before,g.storage.materials)))if(n>0)add(totals.dismantleMaterials??={},id,n);}
 }
}
function enhanceGear(g,star,rng){
 // Work in two rounds, prioritizing weapons, then armor. Reserve half the gold
 // for consumables; stop at +3 early and +5 from star 5. Materials never borrowed.
 const desired=star>=5?5:3, reserve=prepared?Math.max(3500,Math.round(g.gold*.72)):Math.max(1000,Math.round(g.gold*.5));
 for(let pass=0;pass<2;pass++)for(const slot of ['weapon','body','head','arm','offhand','accessory1','accessory2','cloak']){
  for(const m of g.party){
   const gear=m.equip[slot];if(!gear||rank(gear)<Math.max(1,star-1)||(gear.enh??0)>=desired||(prepared&&!['weapon','body'].includes(slot)))continue;
   const q=enhanceQuote(d,g,gear);if(!q?.unlocked||g.gold-q.price<reserve||q.mana?.missing)continue;
   assert(!q.mana,'legacy mana enhancement');
   const before={...g.storage.materials},gold=g.gold;
   try{enhance(d,g,gear,rng);inc('enhancements',1);inc('enhance',gold-g.gold);recordSpend(before,g.storage.materials);}
   catch(e){if(!/足り|不足|必要|上限/.test(e.message))throw e;}
  }
 }
}
function supplies(g,star){
 const stock=itemShopStock(d,g), budget=Math.floor(g.gold*(prepared&&star>=3?.45:.30));let spent=0;
 const targets=prepared&&star>=3&&star<=5?{ether:3,potion:5,revive_salts:2,hi_potion:4,hi_revive_salts:1,panacea:1}:star<=2?{potion:4,ether:1,revive_salts:2,antidote:2,numb_remedy:1,wake_herb:1,throat_drop:1}
 :star<=5?{hi_potion:8,ether:4,hi_revive_salts:3,panacea:1,antidote:2}
 :star<=8?{x_potion:8,hi_ether:4,hi_revive_salts:4,panacea:2,vital_m:2,mana_m:2}
 :{elixir:8,x_ether:4,life_drop:4,panacea:3,vital_l:4,mana_l:4};
 for(const [id,want] of Object.entries(targets)){
  const price=stock.find(x=>x.item.id===id)?.price;if(!price)continue;
  const n=Math.min(want-(g.items[id]??0),Math.floor((budget-spent)/price));
  if(n<=0)continue;
  try{const old=g.gold;buyItem(d,g,id,n);spent+=old-g.gold;}catch(e){if(!/持てない|足りない/.test(e.message))throw e;}
 }
 inc('shop',spent);
}
function claimBooks(g){
 const rows=habitatRewardState(d,g).rows.filter(r=>r.complete&&!r.claimed);
 for(const r of rows){
  const old=g.gold;
  const awards=claimHabitatReward(d,g,r.key);inc('claims',g.gold-old);
  for(const a of awards)if(a.id!=='gold')add(totals.materialLoot,a.id,a.count);
 }
}
const clearRank=g=>Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
const finalBoss=node=>Boolean(node.fixedBattles?.[node.battles]?.boss&&node.fixedBattles[node.battles].label!=='中ボス'&&node.bossKind!=='中ボス');
const placedLevel=(node,id)=>d.encounterStatPreview?.revisions.get(node.rank+':'+d.encounterStatPreview.active[node.rank])?.get(id)?.level??d.monsters.get(id)?.fixedStats?.level??node.level;
const meanEnemyLevel=node=>{const ids=node.sections.flatMap(x=>x.pool).concat(Object.values(node.fixedBattles??{}).flatMap(x=>x.enemies));return ids.length?ids.reduce((n,id)=>n+placedLevel(node,id),0)/ids.length:node.level;};
const nodeLv=new Map(d.worldRoutes.nodes.map(n=>[n.id,meanEnemyLevel(n)]));
function siteChoice(g){
 const accessible=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node})));
 assert(accessible.length);
 const avg=g.party.reduce((n,m)=>n+m.lv,0)/6, maxClear=clearRank(g);
 const equipped=g.party.map(m=>rank(m.equip.weapon)).sort((a,b)=>a-b);
 // Discover from only known accessible sites. Choose a 1-star-higher route
 // once earned level and weapons can support it; don't automatically farm
 // back to an obsolete XP band if a valuable earlier clear is available.
 const rankCap=Math.max(1,Math.min(12,maxClear+1,Math.floor((avg+4)/10)+1,equipped[1]+1));
 const now={seen:g.worldJourney.seen.length,regions:g.worldJourney.stones.length,clear:maxClear};
 if(!discoveryProgress||now.seen>discoveryProgress.seen||now.regions>discoveryProgress.regions||now.clear>discoveryProgress.clear)discoveryProgress={...now,trip};
 const eligible=accessible.filter(x=>x.node.rank<=rankCap);
 const pool=eligible.filter(x=>!(cooldowns[x.node.id]>trip));
 let candidates=pool.length?pool:eligible.length?eligible:accessible;
 if(stopTarget==='map20-main'){
   const final=candidates.find(({node})=>node.id==='map20_void_core'&&!g.cleared?.[node.id]);
   if(final&&equipped[1]>=11&&avg>=Math.max(nodeLv.get(final.node.id),...Object.values(final.node.fixedBattles??{}).flatMap(x=>x.enemies).map(id=>placedLevel(final.node,id)))-5)
     return final;
 }
 if(routePrep==='progressive'){
   // A bounded next-star scout avoids repeating a solved tier indefinitely.
   const ready=maxClear>0&&g.gold>=Math.max(8000,maxClear*2500)&&avg>=maxClear*10-2&&equipped[1]>=maxClear;
   if(ready){
     const scouts=candidates.filter(({node})=>node.rank===maxClear+1&&!node.bossId&&!Object.keys(node.fixedBattles??{}).length&&
      nodeLv.get(node.id)<=avg+5-Math.min(3,losses[node.id]??0));
     if(scouts.length)candidates=scouts;
     else {
       const viableB=candidates.filter(({node})=>node.rank===maxClear+1&&Object.keys(node.fixedBattles??{}).length&&
        Math.max(nodeLv.get(node.id),...Object.values(node.fixedBattles).flatMap(x=>x.enemies).map(id=>placedLevel(node,id)))<=avg+2-Math.min(2,losses[node.id]??0));
       if(viableB.length)candidates=viableB;
     }
   }
 }
 if(routePrep==='prepared'||(routePrep==='progressive'&&!candidates.every(x=>x.node.rank>maxClear))){
   // Avoid chasing a discovered frontier while below the normal site's placed
   // mean level; postpone bosses until their displayed enemy level is close.
   const lowerRisk=candidates.filter(({node})=>{
     const boss=Boolean(node.bossId||Object.keys(node.fixedBattles??{}).length);
     const fixed=Object.values(node.fixedBattles??{}).flatMap(x=>x.enemies);
     const target=boss?Math.max(nodeLv.get(node.id),...fixed.map(id=>placedLevel(node,id))):nodeLv.get(node.id);
     return target<=avg+(boss?1:0);
   });
   if(lowerRisk.length)candidates=lowerRisk;
 }
 // If ordinary progress has stalled for twelve completed trips and no next
 // star is legally eligible, spend some effort exploring actual known exits.
 // Native discovery picks and conditions are unchanged. Budget/Lv/cooldown
 // still limit selection; no automated discovery or extra rewards.
 const stalled=trip-discoveryProgress.trip>=discoveryStallTrips;
 if(stalled&&!eligible.some(x=>x.node.rank>maxClear)&&g.gold>=Math.max(4000,maxClear*1500)){
  const viable=pool.filter(({node})=>{
   const boss=Boolean(node.bossId||Object.keys(node.fixedBattles??{}).length);
   const target=Math.max(nodeLv.get(node.id),...(boss?Object.values(node.fixedBattles??{}).flatMap(x=>x.enemies).map(id=>placedLevel(node,id)):[]));
   return target<=avg+(boss?3:5);
  });
  const pathsFor=({node})=>discoveryCandidates(d,{...g,cleared:{...g.cleared,[node.id]:Math.max(1,g.cleared?.[node.id]??0)}},node,{bossDefeated:true}).filter(c=>c.conditions);
  const main=viable.filter(x=>pathsFor(x).some(c=>c.kind==='main'||c.kind==='region'));
  const side=viable.filter(x=>pathsFor(x).some(c=>c.kind==='sub'));
  if(main.length)candidates=main;else if(side.length)candidates=side;
 }
 const points=({node})=>{
   const known=g.cleared?.[node.id]>0;
   const paths=discoveryCandidates(d,g,node,{bossDefeated:true}).filter(x=>x.conditions);
   const frontier=paths.some(c=>c.kind==='main'||c.kind==='region');
   const broad=paths.some(c=>c.kind==='sub');
   const boss=Boolean(node.bossId||Object.keys(node.fixedBattles??{}).length);
   const delta=nodeLv.get(node.id)-avg;
   // prefer frontier when reasonably viable; prefer higher current enemy
   // level over old displayed level (stale after tuning). Never use unseen
   // fully authored enemy moves to select a combat counter.
   return node.rank*100+(frontier?85:0)+(!known?25:0)+(broad?10:0)
     + (finalBoss(node)&&!known?10:0)
     - Math.max(0,delta-2)*(boss?18:10)-Math.max(0,-delta-3)*7
     - Math.max(0,Math.min(6,losses[node.id]??0)-Math.floor(Math.max(0,trip-(last[node.id]??trip))/retryDecay))*35-(last[node.id]===trip-1?12:0)
     - node.battles*3;
 };
 return candidates.sort((a,b)=>points(b)-points(a)||a.node.id.localeCompare(b.node.id))[0];
}
function selection(g,node){
 const ctx=adventureContextV4(d,g,node.id), desired=[];
 if(effectMode==='none')return {chosen:[],quote:quoteAdventureEffectsV4(g,ctx,[])};
 if(ctx.hasDiscovery)desired.push({key:'discovery'});
 if(progression&&g.cleared?.[node.id]>0&&g.gold<Math.max(12000,node.rank*2800))
  return {chosen:[],quote:quoteAdventureEffectsV4(g,ctx,[])};
 const weakest=[...g.party].sort((a,b)=>score(a,'weapon',a.equip.weapon)-score(b,'weapon',b.equip.weapon)||a.lv-b.lv)[0],kind=preferredKind[weakest.job];
 const tough=!(g.cleared?.[node.id]>0)&&(node.level>=Math.min(...g.party.map(m=>m.lv))||losses[node.id]>0);
 if(tough)desired.push({key:'offense',target:'physical'});
 if(kind&&(rank(weakest.equip.weapon)<node.rank||RARITY_FIRST_IDS.indexOf(weakest.equip.weapon?.rarity??'common')<2))desired.push({key:'precise',target:{category:'weapon',kind}});
 else desired.push({key:'search',target:{category:'weapon'}});
 if(g.cleared?.[node.id]>0)desired.push({key:'rarity'});
 desired.push({key:'enchant',target:weakest.job==='black_mage'?'MAG':weakest.job==='white_mage'?'MND':weakest.job==='thief'?'DEX':'STR'});
 let chosen=[],quote=quoteAdventureEffectsV4(g,ctx,[]);
 for(const entry of desired){
  if(chosen.length===3)break;
  try{
   const q=quoteAdventureEffectsV4(g,ctx,[...chosen,entry]);
   if(q.gold>g.gold*.18||Object.values(q.materials).some(x=>x<0))continue;
   // A uses equipment/imprint/jewel/luck; enhancement uses stones, not mana.
   assert(!Object.keys(q.materials).some(id=>id.startsWith('mana_star_')||id.startsWith('essence_')));
   chosen.push(entry);quote=q;
  }catch(e){if(!/不足|がない|ありません|指定|対象|消費|候補/.test(e.message))throw e;}
 }
 return {chosen,quote};
}
// After three battles, offensive effects expire. Use the native field
// quote/payment transaction to buy combat support *before a known boss*.
// Never use unbanked combat reward G as the budget.
function refreshBossEffect(){
 const g=session.game,run=session.run;
 if(effectMode==='none'||!advancedTactics||run.battle||!isBossBattle(d,run))return 0;
 if(Object.values(run.incense??{}).some(x=>x.battles>0&&x.key.startsWith('odmg:')))return 0;
 const slot=['combat','combat2','combat3'].find(k=>!run.adventureLockedSlotsV4?.includes(k)&&!(run.incense?.[k]?.battles>0));
 if(!slot)return 0;
 const entry={key:'offense',target:'physical'};
 let quote;
 try{quote=quoteAdventureEffectsV4(g,adventureContextV4(d,g,run.dungeonId),[entry]);}
 catch(e){if(/不足/.test(e.message))return 0;throw e;}
 const savedGold=Math.max(0,run.snapshot.gold-(run.adventurePaidV4?.gold??0));
 if(quote.gold>Math.min(g.gold,savedGold)*.30)return 0;
 const before=materials();
 updateAdventureCombatV4(d,session,slot,entry,quote);
 inc('effects',quote.gold);inc('paidEffects',1);recordSpend(before,materials());add(totals.effectCounts,'offense_refresh',1);
 return quote.gold;
}
function persist(){assert(learnStore.flush());assert.equal(totalLearning(),answerTotal());assertCurrent(session.game);if(checkpoint){const tmp=`${checkpoint}.tmp`;writeFileSync(tmp,JSON.stringify({baselineSHA:SHA,effectMode,profile,recoveryPolicy,routePrep,stopTarget,retryDecay,discoveryProgress,discoveryStallTrips,accuracy,seedTag,trip,losses,cooldowns,last,totals,jobProbe,branchLineage,learning:[...learnStorage.m],game:session.game}));renameSync(tmp,checkpoint);}}
function status(){
 const g=session.game;const reached=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 return {reached,endgameMainCleared:Boolean(g.cleared?.map20_void_core),finalBossStar:Math.max(0,...d.worldRoutes.nodes.filter(n=>finalBoss(n)&&g.cleared?.[n.id]>0).map(n=>n.rank)),earnedParty:g.party.map(m=>({job:m.job,lv:m.lv,xp:m.xp,ap:m.ap,equipped:Object.fromEntries(Object.entries(m.equip).map(([k,v])=>[k,v?{star:rank(v),rarity:v.rarity,enh:v.enh}:null])),actions:m.loadout.actions,passives:m.loadout.passives,ultimate:m.loadout.ultimate})),...learned(),lvs:g.party.map(m=>m.lv),gold:g.gold,weapon:g.party.map(m=>({star:rank(m.equip.weapon),rarity:m.equip.weapon?.rarity,enh:m.equip.weapon?.enh})),materials:materials(),discovered:g.worldJourney.seen.length,regions:g.worldJourney.stones.length};
}
const arenaPolicy=process.env.ARENA_POLICY??'none';assert(['none','unlock-transfer'].includes(arenaPolicy));
function nativeArena(tier){
 const g=session.game;assert(inheritanceCanChallenge(g,tier.id));assert(!arenaCleared(g,tier.id));assert(!session.run);
 const words=arenaReviewWords(lex,learnStore).map(w=>w.id);assert(words.length);
 const seed=seedFor('earned-arena',seedTag,trip,tier.rank),random=rngFor(seed);
 for(let i=words.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[words[i],words[j]]=[words[j],words[i]];}
 assertExpeditionWeight(d,g,session.run);recoverTownParty(d,g);assert(partyCanAct(g));
 const horizonMpBudget=horizonAllowance(d,g);
 session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION,arenaTier:tier.id,questionPool:words,stoneId:lex.wordsById.get(words[0]).stoneId,onHitStackingGeneration:activeOnHitStacking(d),...(horizonMpBudget&&{horizonMpBudget})},run=>{pinEnemyActionCounts(d,run);run.enemyConceptRevision=activeEnemyConceptRevision(d);});
 const run=session.run,enemies=[makeEnemy(enemyActionDataForRun(d,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];applyEnemyConcepts(run,enemies);
 const battle=createBattle(d,session.game,{enemies,seed,canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null});session.setBattle(battle);
 let q=0;const base=answerTotal();globalThis.__championMemo=process.env.MEMO==='1';
 const result=runBattle(d,session.game,battle,seed,accuracy,profile,{maxQuestions:maxQuestionsPerBattle,beforeResolve:({correct:ok})=>{
   const word=lex.wordsById.get(words[q%words.length]);const i=base+q;const time=Date.UTC(2026,0,1,3)+Math.floor(i/180)*86400000+(i%180)*30000;
   learnStore.reviewAnswer(word.id,scheduler,{id:seedTag+':arena:'+tier.rank+':'+i,correct:ok,time,index:ok?0:1});
   const rewards=battle.learningRewards??={answers:0,total:0};rewards.answers++;rewards.total+=ok?(d.balance.rewards?.learning_weights?.practice??.8):1;q++;
 }});globalThis.__championMemo=false;assert.equal(q,result.questions);add(totals,'arenaQuestions',q);add(totals,'arenaBattles',1);assert(learnStore.flush());assert.equal(totalLearning(),answerTotal());
 if(result.outcome==='timeout')throw Error('arena verification watchdog, no fabricated loss');
 let unlocked=[];assert(session.save());
 if(result.outcome==='win'){
  session.endBattle((game,settled)=>{finishBattle(d,game,settled.battle);recordMonsterDefeats(game,settled.battle.enemies);});
  session.leaveDungeon((game,settled)=>{unlocked=settleJobArenaVictory(d,game,settled);recoverTownParty(d,game);});
  assert(arenaCleared(session.game,tier.id));assert.equal(unlocked.length,tier.jobs.length);
 }else session.rollbackRun(game=>recoverTownParty(d,game));
 assert.equal(session.run,null);
 return {tier:tier.rank,outcome:result.outcome,questions:q,correct:result.correct,rounds:result.rounds,knockouts:result.knockouts,itemCounts:result.itemCounts,reviewPool:words.length,newJobs:unlocked.length};
}
if(arenaPolicy==='unlock-transfer'&&!jobProbe){
 const before=structuredClone(session.game),attempts=[];
 for(const tier of JOB_ARENA_TIERS){if(arenaCleared(session.game,tier.id))continue;if(!inheritanceCanChallenge(session.game,tier.id))break;const r=nativeArena(tier);attempts.push(r);if(r.outcome!=='win')break;}
 const index=session.game.party.findIndex(m=>m.job==='knight');let transfer=null;
 if(index>=0&&availableJobs(d,session.game).some(j=>j.id==='paladin')){
  const g=session.game,old=structuredClone(g.party[index]);const fee=changeJobAndRecommend(d,g,index,'paladin');const m=g.party[index];
  const newIDs=['V2-paladin-A01','V2-paladin-A02','V2-paladin-A06','V2-paladin-P02','V2-paladin-P03','V2-paladin-P04'];
  // Spend only earned AP. Retain inherited knight taunt, first attack, and
  // primary guard; replace tail options to permit a small role-aware loadout.
  const protect=new Set(['V2-knight-A01','V2-knight-A03','V2-knight-A06',...newIDs]);
  const equipped=[];
  for(const id of newIDs){const skill=d.skills.get(id);if(!learnedSkillLevel(m,skill)&&!learnBlock(d,m,skill))learnAndEquipSkill(d,m,id);
   if(!learnedSkillLevel(m,skill))continue;const list=()=>skill.kind==='passive'?m.loadout.passives:m.loadout.actions;
   if(!list().includes(id)){
    for(let k=0;k<20&&equipBlock(d,m,skill)&&list().some(x=>!protect.has(x));k++){const drop=[...list()].reverse().find(x=>!protect.has(x));unequipSkill(d,g,m,drop);}
    if(!equipBlock(d,m,skill))equipSkill(d,m,id);
   }
   if((skill.kind==='passive'?m.loadout.passives:m.loadout.actions).includes(id))equipped.push(id);
  }
  if(m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
  transfer={index,fee,from:old.job,to:m.job,apBefore:old.ap,apAfter:m.ap,weaponBefore:rank(old.equip.weapon),weaponAfter:rank(m.equip.weapon),equippedNew:equipped,loadout:m.loadout,used:usedCapacity(d,m),capacity:capacity(d,m)};
 }
 recoverTownParty(d,session.game);assertCurrent(session.game);jobProbe={policy:arenaPolicy,sourceTrip:trip,sourceQuestions:totals.questions,attempts,transfer,goldBefore:before.gold,goldAfter:session.game.gold,arenaQuestions:totals.arenaQuestions??0};
 console.log(JSON.stringify({type:'arena-policy',...jobProbe}));persist();
}
const startWall=Date.now();
for(;trip<limit&&totals.battles<maxBattles;){
 const g=session.game,rng=rngFor(seedFor('campaign-policy',seedTag,trip));
 const firstTotals=structuredClone(totals),firstGold=g.gold, firstMat=materials(),firstAp=g.party.reduce((n,m)=>n+m.ap,0),firstLv=g.party.map(m=>m.lv),firstGear=g.party.map(m=>rank(m.equip.weapon)),firstInventory=g.storage.gear.length;
 const apStart=g.party.reduce((n,m)=>n+m.ap,0);
 g.party.forEach(train);add(totals,'apSpend',apStart-g.party.reduce((n,m)=>n+m.ap,0));equip(g);
 const forced=process.env.FORCED_FIRST_SITE&&trip===Number(process.env.FORK_TRIP)?g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node}))).find(x=>x.node.id===process.env.FORCED_FIRST_SITE):null;
 if(process.env.FORCED_FIRST_SITE&&trip===Number(process.env.FORK_TRIP))assert(forced,'forced first site not legally accessible');
 const {stone,node}=forced??siteChoice(g);const star=node.rank;
 clearBag(g,star,rng);
 const clearedStar=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 let scoutPlan=star>clearedStar&&needsScout(g,star);
 if(scoutPlan&&!(g.items.return_feather>0)){
  const price=itemShopStock(d,g).find(x=>x.item.id==='return_feather')?.price;
  if(!price||g.gold-price<2500)scoutPlan=false;
  else{const old=g.gold;buyItem(d,g,'return_feather',1);inc('shop',old-g.gold);add(totals,'featherSpend',old-g.gold);}
 }
 enhanceGear(g,star,rng);supplies(g,star);recoverTownParty(d,g);
 // Buy dungeon info only with modest exposure to preserve the shop budget.
 const book=habitatPrice(d,node.id);
 if(book&&!hasGuildHabitat(g,node.id)&&book<=g.gold*.15){buyGuildHabitat(d,g,node.id);inc('habitat',book);}
 claimBooks(g);
 const {chosen,quote}=selection(g,node);const before=materials();
 const seed=seedFor('campaign-battle',seedTag,trip,node.id);
 startRun(d,session,{quizState:{},dungeonId:node.id,stoneId:'00',worldStoneId:stone,seed,adventureSelection:chosen,adventureQuote:quote});
 inc('effects',quote.gold);inc('paidEffects',chosen.length);recordSpend(before,materials());for(const e of chosen)add(totals.effectCounts,e.key,1);
 let q=0,correct=0,won=0,battles=0,outcome='incomplete',wiped=null,retainedGear=0,lootGold=0,used={},maxBattle=0,fieldGold=0,diagnostics=[];
 while(session.run){
  if(session.run.state==='cleared'){retainedGear=session.run.backpack?.gear?.length??0;returnToTown(d,session);outcome='clear';inc('clears',1);break;}
  if(session.run.state==='loot'){flushPendingLoot(d,session);continue;}
  if(session.run.state==='return_point'){continueRun(session);continue;}
  if(session.run.state==='bounty_choice'){add(totals,'bountyChallenges',1);chooseWorldBounty(d,session,'challenge',session.run.bountyEncounter.instanceId);continue;}
  assert.equal(session.run.state,'ready');
  // A planned scouting expedition legitimately banks earned higher-star gear
  // before a frontier boss using a purchased return feather. Bounded per star;
  // do not label this as a clear or grant any unlock.
  if(scoutPlan&&!session.run.battle&&won>=2&&
    session.run.backpack?.gear?.some(item=>rank(item)>=star)&&returnItems(d,session.game,session.run).includes('return_feather')){
   retainedGear=session.run.backpack?.gear?.length??0;returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='scout';inc('retreats',1);
   add(totals,'scouts',1);add(totals.scoutsByStar??={},star,1);break;
  }
  if(battles&&!session.run.battle){
   const prior={...session.game.items},cost=emptyCost();
   const boss=isBossBattle(d,session.run);
   if(recoveryPolicy==='native')autoRecover(d,session.game,{useItems:true});
   else if(advancedTactics&&boss)autoRecover(d,session.game,{maxSteps:12,useItems:true});
   else if(tactics==='standard'&&session.game.party.some(m=>m.hp<maxHp(d,m)*.55||m.persist?.length))autoRecover(d,session.game,{maxSteps:8,useItems:false});
   if(recoveryPolicy!=='native'){useInterBattleItems(d,session.game,'standard',cost,maxHp);prepareNextBattle(d,session.game);}
   for(const [id,n] of Object.entries(diff(prior,session.game.items)))if(n<0)add(used,id,-n);
   // Return feather when only two members are standing or the whole party has
   // dangerously low HP. This is an actual paid inventory item, not free escape.
   if(session.game.party.filter(m=>m.hp>0).length<=2&&returnItems(d,session.game,session.run).includes('return_feather')){
    retainedGear=session.run.backpack?.gear?.length??0;returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='retreat';inc('retreats',1);break;
   }
  }
  if(!session.run.battle){fieldGold+=refreshBossEffect();startNextBattle(d,session);}
  if(session.run.state==='bounty_choice')continue;
  const battle=session.run.battle,bd=worldDataForRun(d,session.run);
  assert(battle);
  const battleSeed=seedFor(seed,battles,battle.enemies.map(e=>e.monsterId).join(','));
  const picker=new QuestionPicker({lex,store:learnStore,scheduler,stoneId:session.run.stoneId,nowMs:learnClock(),state:session.run.quiz});
  const journal={};let qCount=0;
  globalThis.__championMemo=process.env.MEMO==='1';
  const result=runBattle(bd,session.game,battle,battleSeed,accuracy,profile,{maxQuestions:maxQuestionsPerBattle,...(advancedTactics?{priorityDiagnostic:{guardOnVisibleWarning:true}}:{}),
    beforeResolve:({correct:ok})=>{
      const time=Date.UTC(2026,0,1,3)+Math.floor((answerTotal()+qCount)/180)*86400000+((answerTotal()+qCount)%180)*30000;
      const selected=picker.next(time);assert(selected?.word,'empty learning question');
      learnStore.reviewAnswer(selected.word.id,scheduler,{id:seedTag+':'+(answerTotal()+qCount),correct:ok,time,index:ok?0:1});
      picker.report(selected.word.id,ok);session.run.quiz=picker.toState();
      const rewards=battle.learningRewards??={answers:0,total:0};
      const weights=bd.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};
      rewards.answers++;rewards.total+=ok?(weights[selected.reason]??1):1;qCount++;
      add(journal,selected.reason,1);add(totals.learningReasons??={},selected.reason,1);
    },onAction:a=>{if(a.skillId)add(totals.skillUses??={},a.skillId,1);if(a.blocked)add(totals,'blockedActions',1);}});
  globalThis.__championMemo=false;assert.equal(qCount,result.questions);
  assert(learnStore.flush());
  const role=battle.encounterKind==='bounty'?'bounty':battle.enemies.some(e=>e.boss&&!e.bounty)?(finalBoss(node)&&session.run.floor===node.battles?'boss':'midboss'):battle.enemies.some(e=>d.monsters.get(e.monsterId)?.role==='strong')?'strong':'normal';
  const diag={role,outcome:result.outcome,questions:result.questions,correct:result.correct,rounds:result.rounds,hpBefore:result.hpBefore,hpAfter:result.hpAfter,mpBefore:result.mpBefore,mpAfter:result.mpAfter,hpSpent:result.hpSpent,mpSpent:result.mpSpent,hpMax:result.hpMax,mpMax:result.mpMax,knockouts:result.knockouts,endingKnockouts:result.endingKnockouts,enemyActions:result.enemyActions,itemCounts:result.itemCounts,blocked:result.blocked,learning:journal};
  diagnostics.push(diag);

  q+=result.questions;correct+=result.correct;battles++;maxBattle=Math.max(maxBattle,result.questions);inc('battles',1);inc('questions',result.questions);inc('correct',result.correct);
  for(const [id,n] of Object.entries(result.itemCounts))add(used,id,n);
  if(result.outcome==='timeout'){
   // Do not fabricate a native loss. A verification watchdog aborts this run
   // and reports the unresolved state rather than awarding or settling loot.
   console.log(JSON.stringify({type:'blocked',trip,site:node.id,star,accuracy,reason:'battle question watchdog',q,correct,battles,won,diagnostics,...status()}));
   process.exit(2);
  }
  assert(session.save(),'engine battle save');
  const settlement=afterBattle(d,session);
  for(const grow of settlement.growth??[]){add(totals,'awardedXp',grow.xp??0);add(totals,'awardedAp',grow.ap??0);}
  if(result.outcome!=='win'){outcome=result.outcome;wiped=settlement.wiped??false;inc('defeats',1);add(totals,'wipes',Number(wiped));break;}
  assert.equal(settlement.result,'win');inc('wins',1);won++;
  const loot=settlement.loot;
  if(loot){inc('lootGold',loot.gold);lootGold+=loot.gold;inc('gearLoot',loot.gear.length);for(const {id,count} of loot.materials)add(totals.materialLoot,id,count);}
  if(session.run?.pendingLoot?.length)flushPendingLoot(d,session);
 }
 assert.equal(session.run,null);assert.equal(totalLearning(),answerTotal());
 for(const [id,n] of Object.entries(used))add(totals.itemUse,id,n);
 if(outcome!=='clear'&&outcome!=='scout'){losses[node.id]=(losses[node.id]??0)+1;cooldowns[node.id]=trip+Math.min(8,2+losses[node.id]);}
 else if(outcome==='clear')losses[node.id]=0;
 last[node.id]=trip;
 const matDelta=diff(firstMat,materials());for(const [id,n] of Object.entries(matDelta))add(totals.materialDelta,id,n);
 trip++;
 const s=status();
 console.log(JSON.stringify({type:'trip',baselineSHA:SHA,seedTag,effectMode,profile,recoveryPolicy,routePrep,stopTarget,branchLineage,trip,accuracy,policy,tactics,progression,recommendationEvery,earlyAdvanceMargin,repeatClearedRank,retryDecay,routePolicy:'discovery-frontier',arenaPolicy,arenaQuestions:totals.arenaQuestions??0,discoveryProgress,site:node.id,star,outcome,q,correct,battles,won,maxBattle,lootGold,spentEffects:quote.gold+fieldGold,fieldGold,effects:[...chosen.map(e=>e.key),...(fieldGold?['offense_refresh']:[])],diagnostics,startGold:firstGold,startAp:firstAp,startLvs:firstLv,startWeaponStars:firstGear,startGearStock:firstInventory,endGearStock:session.game.storage.gear.length,goldDelta:s.gold-firstGold,awardedXp:(totals.awardedXp??0)-(firstTotals.awardedXp??0),awardedAp:(totals.awardedAp??0)-(firstTotals.awardedAp??0),wiped,retainedGear,drawnGear:totals.gearLoot-firstTotals.gearLoot,dismantledGear:totals.dismantled-firstTotals.dismantled,materialLoot:diff(firstTotals.materialLoot,totals.materialLoot),materialSpend:diff(firstTotals.materialSpend,totals.materialSpend),dismantleMaterials:diff(firstTotals.dismantleMaterials??{},totals.dismantleMaterials??{}),spentTown:{shop:totals.shop-firstTotals.shop,enhance:totals.enhance-firstTotals.enhance,habitat:totals.habitat-firstTotals.habitat,sales:totals.sales-firstTotals.sales,claims:totals.claims-firstTotals.claims},itemUse:used,materialDelta:matDelta,...s}));
 persist();
 if(stopTarget==='map20-main'?s.endgameMainCleared:s.finalBossStar===12)break;
}
console.log(JSON.stringify({type:'summary',baselineSHA:SHA,effectMode,profile,recoveryPolicy,routePrep,stopTarget,branchLineage,elapsedSeconds:(Date.now()-startWall)/1000,accuracy,seedTag,policy,tactics,retryDecay,routePolicy:'discovery-frontier',arenaPolicy,arenaQuestions:totals.arenaQuestions??0,jobProbe,discoveryProgress,trip,...status(),totals,anyStar12BossClear:status().finalBossStar===12,complete:status().endgameMainCleared,cutoff:stopTarget==='map20-main'&&status().endgameMainCleared?'map20_main_clear':stopTarget==='first-regional-12'&&status().finalBossStar===12?'first_star12_regional_boss':totals.battles>=maxBattles?'battle_limit':'trip_limit'}));
