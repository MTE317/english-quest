// Reproducible organic campaign: real game session, discovery, battle, reward,
// settlement, earned AP, purchased consumables and stock-only gear operations.
// No level, gear, unlock or material injection. Policy is deterministic and
// imperfect, not an optimal playthrough. Fixed starting party throughout.
import {publicDepartureSelection,publicEquipmentFocus,campaignFocusMode,campaignStopSatisfied,observedArenaGates,bountyDecision,campaignCommonStoneRecipes} from './public-campaign-policy.mjs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {getPolicy,retryPenalty,retreatReason,canBuyFeather,shouldPrioritizeDiscovery,xpBlockedFrontier,xpBlockedRiskPool} from '../step2-simulation/policy.mjs';
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,existsSync,renameSync,mkdirSync} from 'node:fs';
import {loadLiveData,loadLiveLearning,loadPublicAdventureData} from '../difficulty-design/live-data.mjs';
import {join} from 'node:path';
import {JOB_ARENA_TIERS,arenaGateStatus} from '../../js/arena-jobs.js';
import {availableJobs} from '../../js/growth.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {evaluate} from '../../js/expr.js?v=skill-growth-2';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems,isBossBattle,updateAdventureCombatV4} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {materialAActive} from '../../js/material-economy-a.js';
import {SingleWriterLearningStore} from '../step8-natural/single-writer.mjs';
import {Scheduler} from '../../js/srs.js';
import {QuestionPicker} from '../../js/picker.js';
import {gearDef,canEquip,equipFromStorage,equipRecommended,maxHp,maxMp,equipmentRequiredLevel} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {enhanceQuote,enhance,dismantle} from '../../js/workshop.js';
import {buyItem,itemShopStock,sellGear} from '../../js/town.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {buyGuildHabitat,habitatPrice,hasGuildHabitat} from '../../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../../js/guild-habitat-rewards.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {readMagicStoneState,equippedMagicStones} from '../../js/magic-stone-state.js';
import {magicStoneContext,quoteTownMagicStoneCraft,executeTownMagicStoneCommand} from '../../js/magic-stone-town.js';
import {fixedEquipmentRun} from '../../js/fixed-equipment-acquisition.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../step2-simulation/replay-combat.mjs';
import {CARRY_PROFILES,profileSelection,purchaseProfile,carryStart,carryRemaining,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {prepareCarrySelection} from '../../js/item-carry.js';
import {rngFor,prepareNextBattle} from '../../../sim/balance.mjs';
const fixedRelease=process.env.FIXED_RELEASE==='1';
const adventure=process.env.PUBLIC_CAMPAIGN==='1'?await loadPublicAdventureData():null;
if(adventure){
 assert(fixedRelease && process.env.NEW_MAGIC==='1');
 assert.deepEqual(adventure.catalog.activeLearningTypes,['words']);
}
const d=adventure?.data??await loadLiveData(fixedRelease?{fixedEquipmentPublicRelease:true}:{});
if(fixedRelease)assert(d.magicStoneRecipesV1?.complete,'正式な魔石レシピが必要です');
assert(materialAActive(d));
assert(d.worldDiscovery);
const lex=adventure?.catalog.lexicon??(await loadLiveLearning()).lexicon;
const scheduler=new Scheduler(adventure?.srs??JSON.parse(readFileSync(new URL('../../../data/srs.json',import.meta.url),'utf8')));
const repoRoot=fileURLToPath(new URL('../../../',import.meta.url));
const SHA=execFileSync('git',['rev-parse','HEAD'],{cwd:repoRoot,encoding:'utf8'}).trim();
if(process.env.BASE_SHA)assert.equal(process.env.BASE_SHA,SHA,'checkout differs from requested SHA');
const enginePaths=['data','game/js','sim','game/verification/difficulty-design','game/verification/step8-natural'];
assert.equal(execFileSync('git',['status','--porcelain','--',...enginePaths],{cwd:repoRoot,encoding:'utf8'}).trim(),'','production or shared verification dependencies modified');
const engineTrees=Object.fromEntries(enginePaths.map(path=>[path,execFileSync('git',['rev-parse','HEAD:'+path],{cwd:repoRoot,encoding:'utf8'}).trim()]));
const runnerFiles=['game/verification/magic-b7/campaign.mjs','game/verification/magic-b7/public-campaign-policy.mjs','game/verification/step2-simulation/replay-combat.mjs','game/verification/step2-simulation/policy.mjs','game/verification/star13-readiness/carry-profiles.mjs'];
const policyHash=createHash('sha256');
for(const file of runnerFiles)policyHash.update(readFileSync(new URL('../../../'+file,import.meta.url)));
const runnerSHA=policyHash.digest('hex');
const accuracy=Number(process.argv[2]??1),seedTag=process.argv[3]??'a';
const profile=process.env.PROFILE??'standard',p=getPolicy(profile);
const limit=Number(process.env.MAX_TRIPS??220),checkpoint=process.env.CHECKPOINT;
const arenaCheckpointDir=process.env.ARENA_CHECKPOINT_DIR;
if(arenaCheckpointDir){assert(adventure,'arena fixtures require public campaign data');mkdirSync(arenaCheckpointDir,{recursive:true});}
const maxQuestionsPerBattle=Number(process.env.MAX_BATTLE_QUESTIONS??400);
const maxBattles=Number(process.env.MAX_BATTLES??5000);
assert(Number.isFinite(accuracy)&&accuracy>0&&accuracy<=1&&seedTag.length>0);
for(const cap of [limit,maxQuestionsPerBattle,maxBattles])assert(Number.isSafeInteger(cap)&&cap>0);
assert(!process.env.BRANCH_FROM&&!process.env.ENDGAME_FROM&&!process.env.CAMPAIGN_HISTORY,'STEP2 requires fresh or matching STEP2 checkpoint');
const policy='step2-v1',prepared=p.nativeRecovery,scout=p.scoutLimit>0;
const tactics=profile==='beginner'?'standard':'adaptive';
const scoutLimit=p.scoutLimit,advancedTactics=p.guardWarnings;
const needsScout=(g,star)=>scout&&(totals.scoutsByStar?.[star]??0)<scoutLimit&&g.party.filter(m=>rank(m.equip.weapon)>=star).length<5;
const progression=profile==='advanced'||profile==='completionist';
const recommendationEvery=p.recommendEvery,retryDecay=p.retryDecay;
const earlyAdvanceMargin=0,repeatClearedRank=false;
const effectMode=process.env.EFFECTS??'standard';
assert(['standard','none','loot-search'].includes(effectMode));
assert(fixedRelease||effectMode!=='loot-search');
const recoveryPolicy=p.nativeRecovery?'native':'threshold',routePrep=p.routePrep,stopTarget=process.env.STOP_TARGET??(adventure?'map20-main':fixedRelease?'first-regional-3':'map20-main');
assert(['map20-main','first-regional-3','first-regional-12'].includes(stopTarget));
const focusMode=campaignFocusMode({publicCampaign:Boolean(adventure),fixedRelease,requested:process.env.FOCUS});
const routeCap=Number(process.env.ROUTE_CAP??(stopTarget==='first-regional-3'?3:12));
assert(Number.isInteger(routeCap)&&routeCap>=1&&routeCap<=12);
const bountyPolicy=process.env.BOUNTY_POLICY??'all';
assert(['all','skip','safe'].includes(bountyPolicy));
const carryProfile=process.env.CARRY_PROFILE??null;
if(carryProfile)assert(adventure&&Object.hasOwn(CARRY_PROFILES,carryProfile),'named carry profile requires public campaign');
const config={...(carryProfile?{carryProfile}:{}),...(adventure?{words:lex.words.length,publicCampaign:true}:{}),runnerSHA,routeCap,engineTrees,accuracy,seedTag,profile,effectMode,focusMode,bountyPolicy,stopTarget,maxQuestionsPerBattle,...(fixedRelease?{fixedRelease:true}:{})};
const learnClock=()=>Date.UTC(2026,0,1,3)+Math.floor(totals.questions/180)*86400000+(totals.questions%180)*30000;
assert(accuracy>0&&accuracy<=1&&Number.isInteger(limit)&&limit>0);
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const saveStore=new Storage(),learnStorage=new Storage();
const session=new GameSession({storage:saveStore,now:()=>1700000000000});
let learnStore;
let discoveryProgress=null,zeroXpStreak=0;const discoveryStallTrips=p.stallTrips;
let trip=0,losses={},cooldowns={},last={},jobProbe=null,branchLineage=null,totals={battles:0,wins:0,defeats:0,retreats:0,clears:0,questions:0,correct:0,lootGold:0,shop:0,enhance:0,effects:0,habitat:0,claims:0,sales:0,gearLoot:0,dismantled:0,enhancements:0,paidEffects:0,materialLoot:{},materialSpend:{},materialDelta:{},itemUse:{},effectCounts:{}};
if(checkpoint&&existsSync(checkpoint)){
 const saved=JSON.parse(readFileSync(checkpoint,'utf8'));
 const capRepair=process.env.ROUTE_CAP_REPAIR==='1';
 assert(!(capRepair&&process.env.AUDIT_RESUME_SAME_ENGINE==='1'),'choose exactly one checkpoint branching mechanism');
 if(capRepair){
  assert.equal(saved.config.routeCap,undefined,'route-cap repair only accepts the prior capped harness');
  const {runnerSHA:oldRunner,...oldComparable}=saved.config;
  const {runnerSHA:newRunner,routeCap:newCap,...newComparable}=config;
  assert.equal(newCap,12);assert.deepEqual(oldComparable,newComparable,'non-cap policy changed in repair');
 }else if(process.env.AUDIT_RESUME_SAME_ENGINE==='1'){
  // Only verification-runner corrections may branch an earned checkpoint.
  // Source engine trees and all policy settings other than runner code must
  // agree; the old runner hash is recomputed from its actual Git commit.
  const oldSHA=saved.baselineSHA;
  assert.equal(execFileSync('git',['rev-parse','--verify',oldSHA+'^{commit}'],{cwd:repoRoot,encoding:'utf8'}).trim(),oldSHA);
  const oldHash=createHash('sha256');
  for(const file of runnerFiles)
   oldHash.update(execFileSync('git',['show',oldSHA+':'+file],{cwd:repoRoot,maxBuffer:64*1024*1024}));
  assert.equal(oldHash.digest('hex'),saved.config.runnerSHA,'source runner hash mismatch');
  for(const [key,tree] of Object.entries(engineTrees))
   assert.equal(execFileSync('git',['rev-parse',oldSHA+':'+key],{cwd:repoRoot,encoding:'utf8'}).trim(),tree,'source engine tree mismatch: '+key);
  const {runnerSHA:oldRunner,...oldConfig}=saved.config,{runnerSHA:newRunner,...newConfig}=config;
  assert.deepEqual(oldConfig,newConfig,'engine or policy configuration changed');
 }else assert.deepEqual(saved.config,config,'checkpoint policy, accuracy, seed or runner mismatch');
 if(process.env.AUDIT_RESUME_SAME_ENGINE!=='1')assert.equal(saved.baselineSHA,SHA,'checkpoint engine mismatch');
 ({trip,losses,cooldowns,last,totals,discoveryProgress}=saved);
 zeroXpStreak=saved.zeroXpStreak??0;
 jobProbe=null;branchLineage=capRepair?{fromTrip:saved.trip,oldRunner:saved.config.runnerSHA,newRunner:config.runnerSHA,change:'verification-only hardcoded rankCap 3 repaired to 12'}:process.env.AUDIT_RESUME_SAME_ENGINE==='1'?{fromTrip:saved.trip,sourceBaseline:saved.baselineSHA,oldRunner:saved.config.runnerSHA,newRunner:config.runnerSHA,change:'verification-only zero-XP frontier recovery; original game engine and policy config verified'}:saved.branchLineage??null;
 assert(session.startNew(saved.game));learnStorage.m=new Map(saved.learning);
}else assert(session.startNew(createNewGame(d,defaultPartySpecs(d))));
learnStore=new SingleWriterLearningStore(learnStorage);
const totalLearning=()=>[...learnStore.daily.values()].reduce((n,x)=>n+x.answered,0);
assert.equal(totalLearning(),totals.questions);
const learned=()=>({introduced:learnStore.introducedIds().size,mastered:learnStore.everLearned.size,seen:learnStore.size});
function assertCurrent(g){
 assert.equal(g.adventureDesignVersion,4);assert.equal(g.materialCleanupVersion,2);
 assert.equal(g.worldJourney.discoveryVersion,1);assert.equal(g.party.length,6);
 if(fixedRelease){assert(fixedEquipmentRun(g));assert([...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].every(item=>Number.isInteger(item.quality)&&item.quality>=0&&item.quality<=3&&d.fixedEquipmentCatalog.get(item.id)));}
 assert(Number.isSafeInteger(g.gold)&&g.gold>=0);
 for(const [id,count] of Object.entries(g.storage.materials)){
  assert(!/^(mana_star_|essence_|enchant_powder)/.test(id),'retired material '+id);
  assert(Number.isSafeInteger(count)&&count>=0,id);
  if(fixedRelease)assert(d.materials.has(id),'未登録素材: '+id);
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
// Track the actual equipped weapon family for legal stock-only gear choices.
for(const m of session.game.party)if(m.equip.weapon)preferredKind[m.job]=gearDef(d,m.equip.weapon).kind;
const rank=gear=>gear?gearDef(d,gear).star:0;
function score(m,slot,gear){
 if(!gear)return 0;
 const def=gearDef(d,gear),ri=Math.max(0,RARITY_FIRST_IDS.indexOf(gear.rarity));
 // Preserve starting weapon family so the learned loadout stays usable.
 if(slot==='weapon'&&def.kind!==preferredKind[m.job])return -Infinity;
 if(slot==='offhand'&&def.slot!=='shield')return -Infinity;
 const value=rank(gear)*100+(fixedRelease?(gear.quality??0)*7:ri*7+(gear.enh??0)*4);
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
 // Retain alternatives for multiple party members and future levels.
 const groups=new Map();
 for(const gear of g.storage.gear){
  const def=gearDef(d,gear),key=[def.slot,def.kind,def.weightClass??def.armorType??def.armorWeight??'',def.star].join('/');
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(gear);
 }
 const kept=new Set();
 for(const group of groups.values()){
  group.sort((a,b)=>(fixedRelease?(b.quality??0)-(a.quality??0):RARITY_FIRST_IDS.indexOf(b.rarity)-RARITY_FIRST_IDS.indexOf(a.rarity)||(b.enh??0)-(a.enh??0))||String(a.uid).localeCompare(String(b.uid)));
  const def=gearDef(d,group[0]);
  const useful=prepared||def.slot!=='weapon'||Object.values(preferredKind).includes(def.kind);
  for(const gear of group.slice(0,useful&&rank(group[0])>=Math.max(1,star-1)?p.keep:0))kept.add(gear.uid);
 }
 for(const gear of [...g.storage.gear]){
  if(kept.has(gear.uid))continue;
  if(fixedRelease||g.gold<(prepared?Math.max(5000,star*2300):Math.max(1500,star*1000))&&rng()<.6){const old=g.gold;sellGear(d,g,gear.uid);inc('sales',g.gold-old);}
  else {const before={...g.storage.materials};dismantle(d,g,gear,rng);inc('dismantled',1);for(const [id,n] of Object.entries(diff(before,g.storage.materials)))if(n>0)add(totals.dismantleMaterials??={},id,n);}
 }
}
function enhanceGear(g,star,rng){
 if(fixedRelease)return;
 // Work in two rounds, prioritizing weapons, then armor; use profile caps and
 // reserve, and only earned materials.
 const desired=star>=5?p.enhanceLate:p.enhanceEarly, reserve=Math.max(1000,Math.round(g.gold*p.enhanceReserve));
 for(let pass=0;pass<2;pass++)for(const slot of ['weapon','body','head','arm','offhand','accessory1','accessory2','cloak']){
  for(const m of g.party){
   const gear=m.equip[slot];if(!gear||rank(gear)<Math.max(1,star-1)||(gear.enh??0)>=desired||(profile==='beginner'&&!['weapon','body'].includes(slot)))continue;
   const q=enhanceQuote(d,g,gear);if(!q?.unlocked||g.gold-q.price<reserve||q.mana?.missing)continue;
   assert(!q.mana,'legacy mana enhancement');
   const before={...g.storage.materials},gold=g.gold;
   try{enhance(d,g,gear,rng);inc('enhancements',1);inc('enhance',gold-g.gold);recordSpend(before,g.storage.materials);}
   catch(e){if(!/足り|不足|必要|上限/.test(e.message))throw e;}
  }
 }
}
// In the fixed-release smoke, craft at most one earned common stone per trip.
// Common stones do not create a dedicated weapon-change constraint for the
// baseline recommendation policy. Dedicated stones are separately UI-tested.
function craftEarnedStone(){
 if(!fixedRelease)return;
 assert(session.save());
 const g=session.game, ctx=magicStoneContext(d,g), before=materials(), oldGold=g.gold;
 for(const m of g.party){
  if(equippedMagicStones(g,m.id).length)continue;
  for(const item of campaignCommonStoneRecipes(magicStoneCatalog,ctx,{newMagic:process.env.NEW_MAGIC==='1'})){
   const recipe=ctx.recipes.get(item.itemId);if(!recipe)continue;
   for(let i=0;i<recipe.options.length;i++){
    const q=quoteTownMagicStoneCraft(session,d,{itemId:item.itemId,recipeIndex:i,qty:1});
    if(!q.affordable||g.gold-q.gold<Math.max(2000,g.gold*.5))continue;
    const n=readMagicStoneState(session.game).revision;
    executeTownMagicStoneCommand(session,d,{type:'craft',itemId:item.itemId,recipeIndex:i,qty:1,requestId:`smoke-craft-${n}`,expectedRevision:n});
    const created=readMagicStoneState(session.game).instances.find(x=>x.itemId===item.itemId&&x.ownerMemberId===null);
    assert(created,'制作した魔石の現物がありません');
    executeTownMagicStoneCommand(session,d,{type:'equip',uid:created.uid,memberId:m.id,slotIndex:0,requestId:`smoke-equip-${n}`,expectedRevision:n+1});
    add(totals,'magicCrafted',1);add(totals,'magicSpend',oldGold-session.game.gold);recordSpend(before,materials());return;
   }
  }
 }
}
function supplies(g,star){
 const stock=itemShopStock(d,g), budget=Math.floor(g.gold*p.supplyBudget);let spent=0;
 const targets=profile==='advanced'&&star>=3&&star<=5?{ether:3,potion:5,revive_salts:2,hi_potion:4,hi_revive_salts:1,panacea:1}:star<=2?{potion:4,ether:1,revive_salts:2,antidote:2,numb_remedy:1,wake_herb:1,throat_drop:1}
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
const fixedTarget=node=>Math.max(nodeLv.get(node.id),...Object.values(node.fixedBattles??{}).flatMap(x=>x.enemies).map(id=>placedLevel(node,id)));
const highestPlacedLevel=node=>Math.max(nodeLv.get(node.id),...node.sections.flatMap(x=>x.pool).concat(Object.values(node.fixedBattles??{}).flatMap(x=>x.enemies),(node.bounties??[]).map(x=>x.id)).map(id=>placedLevel(node,id)));
const nativeOverlevelFormula=d.balance.battle_formulas?.overlevel??'max(0, 1 - 0.25 * max(0, (Lv - enemyLv) - 1))';
function siteChoice(g){
 const accessible=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node})));
 assert(accessible.length);
 const avg=g.party.reduce((n,m)=>n+m.lv,0)/6, maxClear=clearRank(g);
 const equipped=g.party.map(m=>rank(m.equip.weapon)).sort((a,b)=>a-b);
 // Discover from only known accessible sites. Choose a 1-star-higher route
 // once earned level and weapons can support it; don't automatically farm
 // back to an obsolete XP band if a valuable earlier clear is available.
 const rankCap=Math.max(1,Math.min(routeCap,maxClear+1,Math.floor((avg+4)/10)+1,equipped[1]+1));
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
       else {
         const forced=xpBlockedFrontier(p,{ready,maxClear,level:avg,candidates,
           targetLevel:({node})=>fixedTarget(node),
           canGainXp:({node})=>g.party.some(m=>evaluate(nativeOverlevelFormula,{Lv:m.lv,enemyLv:highestPlacedLevel(node)})>0)});
         if(forced.length)candidates=forced;
       }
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
   if(lowerRisk.length)candidates=xpBlockedRiskPool(p,{
     stalled:trip-discoveryProgress.trip>=p.stallTrips,
     funded:g.gold>=Math.max(8000,maxClear*2500),level:avg,candidates,lowerRisk,zeroXpStreak,
     canGainXp:({node})=>g.party.some(m=>evaluate(nativeOverlevelFormula,{Lv:m.lv,enemyLv:highestPlacedLevel(node)})>0),
     targetLevel:({node})=>fixedTarget(node)
   });
 }
 // If ordinary progress has stalled for twelve completed trips and no next
 // star is legally eligible, spend some effort exploring actual known exits.
 // Native discovery picks and conditions are unchanged. Budget/Lv/cooldown
 // still limit selection; no automated discovery or extra rewards.
 const stalled=shouldPrioritizeDiscovery(p,{trip,lastProgress:discoveryProgress.trip,level:avg,maxLevel:120,unseenMain:!g.worldJourney.seen.includes(d.worldRoutes.nodes.find(n=>n.id==="map20_void_core")?.key)});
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
   return node.rank*100+(frontier?p.frontier:0)+(!known?p.unseen:0)+(broad?p.side:0)
     + (finalBoss(node)&&!known?10:0)
     - Math.max(0,delta-2)*(boss?18:10)-Math.max(0,-delta-3)*7
     - retryPenalty(losses[node.id]??0,last[node.id]??trip,trip,p)-(last[node.id]===trip-1?12:0)
     - node.battles*3;
 };
 return candidates.sort((a,b)=>points(b)-points(a)||a.node.id.localeCompare(b.node.id))[0];
}
function selection(g,node){
 const tough=!(g.cleared?.[node.id]>0)&&(node.level>=Math.min(...g.party.map(m=>m.lv))||losses[node.id]>0);
 if(fixedRelease)return publicDepartureSelection(d,g,node,{mode:effectMode,slots:p.slots,budget:p.effectBudget,tough,progression});
 const ctx=adventureContextV4(d,g,node.id), desired=[];
 if(effectMode==='none')return {chosen:[],quote:quoteAdventureEffectsV4(g,ctx,[])};
 if(ctx.hasDiscovery)desired.push({key:'discovery'});
 if(progression&&g.cleared?.[node.id]>0&&g.gold<Math.max(12000,node.rank*2800))
  return {chosen:[],quote:quoteAdventureEffectsV4(g,ctx,[])};
 const weakest=[...g.party].sort((a,b)=>score(a,'weapon',a.equip.weapon)-score(b,'weapon',b.equip.weapon)||a.lv-b.lv)[0],kind=preferredKind[weakest.job];
 if(tough)desired.push({key:'offense',target:'physical'});
 if(kind&&(rank(weakest.equip.weapon)<node.rank||RARITY_FIRST_IDS.indexOf(weakest.equip.weapon?.rarity??'common')<2))desired.push({key:'precise',target:{category:'weapon',kind}});
 else desired.push({key:'search',target:{category:'weapon'}});
 if(g.cleared?.[node.id]>0)desired.push({key:fixedRelease?'quality':'rarity'});
 if(!fixedRelease)desired.push({key:'enchant',target:weakest.job==='black_mage'?'MAG':weakest.job==='white_mage'?'MND':weakest.job==='thief'?'DEX':'STR'});
 let chosen=[],quote=quoteAdventureEffectsV4(g,ctx,[]);
 for(const entry of desired){
  if(chosen.length===p.slots)break;
  try{
   const q=quoteAdventureEffectsV4(g,ctx,[...chosen,entry]);
   if(q.gold>g.gold*p.effectBudget||Object.values(q.materials).some(x=>x<0))continue;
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
 if(fixedRelease||effectMode==='none'||!advancedTactics||run.battle||!isBossBattle(d,run))return 0;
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
function persist(){
 assert(learnStore.flush());assert.equal(totalLearning(),totals.questions);assertCurrent(session.game);
 const snapshot=()=>({baselineSHA:SHA,config,trip,losses,cooldowns,last,totals,discoveryProgress,zeroXpStreak,learning:[...learnStorage.m],game:session.game});
 if(checkpoint){const tmp=`${checkpoint}.tmp`;writeFileSync(tmp,JSON.stringify(snapshot()));renameSync(tmp,checkpoint);}
 // Store only actually cleared gate sites, not pretend that a later gate
 // also grants prerequisite arena victories. Separate arena runs must admit
 // via inheritanceCanChallenge and settle actual predecessor victories.
 if(arenaCheckpointDir)for(const {id,gate} of observedArenaGates(d,session.game)){
   const path=join(arenaCheckpointDir,id+'-first-observed-gate.json');
   if(existsSync(path)){
     const old=JSON.parse(readFileSync(path,'utf8'));assert.equal(old.baselineSHA,SHA);assert.deepEqual(old.config,config);continue;
   }
   writeFileSync(path,JSON.stringify({...snapshot(),arenaTier:id,arenaGate:gate}),{flag:'wx'});
 }
}
function status(){
 const g=session.game;const reached=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 return {reached,unlockedJobs:availableJobs(d,g).map(j=>j.id),arenaGates:Object.fromEntries(JOB_ARENA_TIERS.map(t=>[t.id,arenaGateStatus(g,t.id)])),endgameMainCleared:Boolean(g.cleared?.map20_void_core),finalBossStar:Math.max(0,...d.worldRoutes.nodes.filter(n=>finalBoss(n)&&g.cleared?.[n.id]>0).map(n=>n.rank)),earnedParty:g.party.map(m=>({job:m.job,lv:m.lv,xp:m.xp,ap:m.ap,equipped:Object.fromEntries(Object.entries(m.equip).map(([k,v])=>[k,v?{star:rank(v),rarity:v.rarity,enh:v.enh,quality:v.quality}:null])),actions:m.loadout.actions,passives:m.loadout.passives,ultimate:m.loadout.ultimate,learned:m.learned,skillLevels:m.skillLevels})),...learned(),lvs:g.party.map(m=>m.lv),gold:g.gold,weapon:g.party.map(m=>({star:rank(m.equip.weapon),rarity:m.equip.weapon?.rarity,enh:m.equip.weapon?.enh,quality:m.equip.weapon?.quality})),materials:materials(),discovered:g.worldJourney.seen.length,regions:g.worldJourney.stones.length};
}
const startWall=Date.now();
for(;trip<limit&&totals.battles<maxBattles&&!session.game.cleared?.map20_void_core;){
 let g=session.game;const rng=rngFor(seedFor('campaign-policy',seedTag,trip));
 const firstTotals=structuredClone(totals),firstGold=g.gold, firstMat=materials(),firstAp=g.party.reduce((n,m)=>n+m.ap,0),firstLv=g.party.map(m=>m.lv),firstGear=g.party.map(m=>rank(m.equip.weapon)),firstInventory=g.storage.gear.length;
 const apStart=g.party.reduce((n,m)=>n+m.ap,0);
 g.party.forEach(train);add(totals,'apSpend',apStart-g.party.reduce((n,m)=>n+m.ap,0));equip(g);
 const {stone,node}=siteChoice(g);const star=node.rank;
 clearBag(g,star,rng);
 craftEarnedStone();g=session.game;
 const clearedStar=Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank));
 let scoutPlan=star>clearedStar&&needsScout(g,star);
 if(!carryProfile&&!(g.items.return_feather>0)){
  const price=itemShopStock(d,g).find(x=>x.item.id==='return_feather')?.price;
  if(canBuyFeather(p,{count:g.items.return_feather??0,price,gold:g.gold})){
   const old=g.gold;buyItem(d,g,'return_feather',1);inc('shop',old-g.gold);add(totals,'featherSpend',old-g.gold);
  }else scoutPlan=false;
 }
 enhanceGear(g,star,rng);
 let provision=null;
 if(carryProfile){
   provision=purchaseProfile(d,g,profileSelection(d,g,star,carryProfile),Math.floor(g.gold*p.supplyBudget));
   inc('shop',provision.cost);
   if(!provision.selection.return_feather)scoutPlan=false;
 }else supplies(g,star);
 recoverTownParty(d,g);
 // Buy dungeon info only with modest exposure to preserve the shop budget.
 const book=habitatPrice(d,node.id);
 if(book&&!hasGuildHabitat(g,node.id)&&book<=g.gold*.15){buyGuildHabitat(d,g,node.id);inc('habitat',book);}
 claimBooks(g);
 const {chosen,quote}=selection(g,node);const before=materials();
 const weakest=[...g.party].sort((a,b)=>score(a,'weapon',a.equip.weapon)-score(b,'weapon',b.equip.weapon)||a.lv-b.lv)[0];
 const focus=fixedRelease?publicEquipmentFocus(d,node,{kind:preferredKind[weakest.job],weaponStar:rank(weakest.equip.weapon),quality:weakest.equip.weapon?.quality??0,enabled:focusMode==='auto'}):null;
 const startGoldBeforeDeparture=g.gold;
 const seed=seedFor('campaign-battle',seedTag,trip,node.id);
 const selected=adventure?(provision?.selection??prepareCarrySelection(d,g.items,null).selection):undefined;
 startRun(d,session,{quizState:{},dungeonId:node.id,stoneId:'00',worldStoneId:stone,seed,adventureSelection:chosen,adventureQuote:quote,equipmentFocus:focus,itemCarrySelection:selected});
 const carry=adventure?carryStart(d,session,selected):null;let remaining=carry?carryRemaining(d,session):null;
 if(carry&&!selected.return_feather)scoutPlan=false;
 assert.equal(session.game.gold,startGoldBeforeDeparture-quote.gold-d.worldRoutes.expeditionFee,'出発費用の実支払い');
 for(const [id,n] of Object.entries(diff(before,materials())))assert.equal(n,-(quote.materials[id]??0),'出発素材の実支払い');
 for(const [id,n] of Object.entries(quote.materials))assert.equal(materials()[id]??0,(before[id]??0)-n);
 if(fixedRelease)assert.deepEqual(session.run.equipmentFocus??null,focus);
 inc('effects',quote.gold);inc('paidEffects',chosen.length);recordSpend(before,materials());for(const e of chosen)add(totals.effectCounts,e.key,1);
 add(totals,'departureFees',d.worldRoutes.expeditionFee);
 let q=0,correct=0,won=0,battles=0,outcome='incomplete',wiped=null,retainedGear=0,lootGold=0,used={},maxBattle=0,fieldGold=0,diagnostics=[],bountyChoices=[],retreatCause=null;
 while(session.run){
  if(session.run.state==='cleared'){retainedGear=session.run.backpack?.gear?.length??0;returnToTown(d,session);outcome='clear';inc('clears',1);break;}
  if(session.run.state==='loot'){flushPendingLoot(d,session);continue;}
  if(session.run.state==='return_point'){continueRun(session);continue;}
  if(session.run.state==='bounty_choice'){
   const party=session.game.party.map(m=>({hpRatio:m.hp/maxHp(d,m),mpRatio:m.mp/Math.max(1,maxMp(d,m)),
    weaponStar:rank(m.equip.weapon),bodyStar:rank(m.equip.body),disabled:(m.persist??[]).includes('petrify')}));
   const decision=bountyDecision(bountyPolicy,{star,party});
   bountyChoices.push({floor:session.run.floor,battlesDone:session.run.battlesDone,...decision,party});
   add(totals,'bountyOffers',1);
   add(totals,decision.choice==='challenge'?'bountyChallenges':'bountySkips',1);
   chooseWorldBounty(d,session,decision.choice,session.run.bountyEncounter.instanceId);continue;
  }
  assert.equal(session.run.state,'ready');
  // A planned scouting expedition legitimately banks earned higher-star gear
  // before a frontier boss using a purchased return feather. Bounded per star;
  // do not label this as a clear or grant any unlock.
  if(scoutPlan&&!session.run.battle&&won>=2&&
    session.run.backpack?.gear?.some(item=>rank(item)>=star)&&returnItems(d,session.game,session.run).includes('return_feather')){
   retainedGear=session.run.backpack?.gear?.length??0;if(carry){remaining=carryRemaining(d,session);remaining.return_feather--;}returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='scout';retreatCause='earned_scout_gear';inc('retreats',1);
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
   const party=session.game.party;
   retreatCause=retreatReason(p,{
    canReturn:returnItems(d,session.game,session.run).includes('return_feather'),
    alive:party.filter(m=>m.hp>0).length,
    hpRatio:party.reduce((n,m)=>n+Math.max(0,m.hp),0)/party.reduce((n,m)=>n+maxHp(d,m),0),
    mpRatio:party.reduce((n,m)=>n+Math.max(0,m.mp),0)/Math.max(1,party.reduce((n,m)=>n+maxMp(d,m),0)),
    hasLoot:Boolean(session.run.backpack?.gear?.length),isBoss:boss
   });
   if(retreatCause){
    retainedGear=session.run.backpack?.gear?.length??0;if(carry){remaining=carryRemaining(d,session);remaining.return_feather--;}returnToTown(d,session,'return_feather');add(used,'return_feather',1);outcome='retreat';inc('retreats',1);break;
   }
  }
  if(!session.run.battle){fieldGold+=refreshBossEffect();startNextBattle(d,session);}
  if(session.run.state==='bounty_choice')continue;
  const battle=session.run.battle,bd=worldDataForRun(d,session.run);
  if(adventure)assert.equal(bd.enemyProfileRevision,1);
  assert(battle);
  const battleSeed=seedFor(seed,battles,battle.enemies.map(e=>e.monsterId).join(','));
  const picker=new QuestionPicker({lex,store:learnStore,scheduler,stoneId:session.run.stoneId,nowMs:learnClock(),state:session.run.quiz});
  const journal={};let qCount=0;
  const carryBefore=carry?carryRemaining(d,session):null;
  globalThis.__championMemo=false;
  const result=runBattle(bd,session.game,battle,battleSeed,accuracy,profile,{maxQuestions:maxQuestionsPerBattle,...(advancedTactics?{priorityDiagnostic:{guardOnVisibleWarning:true}}:{}),
    beforeResolve:({correct:ok})=>{
      const time=Date.UTC(2026,0,1,3)+Math.floor((totals.questions+qCount)/180)*86400000+((totals.questions+qCount)%180)*30000;
      const selected=picker.next(time);assert(selected?.word,'empty learning question');
      learnStore.reviewAnswer(selected.word.id,scheduler,{id:seedTag+':'+(totals.questions+qCount),correct:ok,time,index:ok?0:1});
      picker.report(selected.word.id,ok);session.run.quiz=picker.toState();
      const rewards=battle.learningRewards??={answers:0,total:0};
      const weights=bd.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};
      rewards.answers++;rewards.total+=ok?(weights[selected.reason]??1):1;qCount++;
      add(journal,selected.reason,1);add(totals.learningReasons??={},selected.reason,1);
    },onAction:a=>{if(a.skillId&&!a.blocked)add(totals.skillUses??={},a.skillId,1);if(a.blocked)add(totals,'blockedActions',1);}});
  globalThis.__championMemo=false;assert.equal(qCount,result.questions);
  assert(learnStore.flush());
  const role=battle.encounterKind==='bounty'?'bounty':battle.enemies.some(e=>e.boss&&!e.bounty)?(finalBoss(node)&&session.run.floor===node.battles?'boss':'midboss'):battle.enemies.some(e=>d.monsters.get(e.monsterId)?.role==='strong')?'strong':'normal';
  if(carry)remaining=carryRemaining(d,session);
  const diag={carryBefore,carryRemaining:remaining,role,outcome:result.outcome,questions:result.questions,correct:result.correct,rounds:result.rounds,hpBefore:result.hpBefore,hpAfter:result.hpAfter,mpBefore:result.mpBefore,mpAfter:result.mpAfter,hpSpent:result.hpSpent,mpSpent:result.mpSpent,hpMax:result.hpMax,mpMax:result.mpMax,knockouts:result.knockouts,endingKnockouts:result.endingKnockouts,enemyActions:result.enemyActions,itemCounts:result.itemCounts,blocked:result.blocked,learning:journal};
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
  if(loot){inc('lootGold',loot.gold);lootGold+=loot.gold;inc('gearLoot',loot.gear.length);for(const {id,count} of [...loot.materials,...(loot.gathered??[])])add(totals.materialLoot,id,count);}
  if(session.run?.pendingLoot?.length)flushPendingLoot(d,session);
 }
 assert.equal(session.run,null);assert.equal(totalLearning(),totals.questions);
 const carryResult=carry?carryAudit(d,carry,remaining,used):null;
 for(const [id,n] of Object.entries(used))add(totals.itemUse,id,n);
 if(outcome!=='clear'&&outcome!=='scout'){losses[node.id]=(losses[node.id]??0)+1;cooldowns[node.id]=trip+Math.min(8,2+losses[node.id]);}
 else if(outcome==='clear'){losses[node.id]=0;delete cooldowns[node.id];}
 if(outcome!=='scout')last[node.id]=trip;
 const matReturn=diff(before,materials());
 for(const [id,count] of Object.entries(quote.materials??{}))add(matReturn,id,count);
 // Current generation only spends selected materials at departure; no field purchases.
 const returnedMaterials=fixedRelease?Object.fromEntries(Object.entries(matReturn).filter(([,n])=>n>0)):null;
 const matDelta=diff(firstMat,materials());for(const [id,n] of Object.entries(matDelta))add(totals.materialDelta,id,n);
 trip++;
 const s=status();
 const apSpent=(totals.apSpend??0)-(firstTotals.apSpend??0),awardedAp=(totals.awardedAp??0)-(firstTotals.awardedAp??0);
 const finalAp=session.game.party.reduce((n,m)=>n+m.ap,0);
 const apRetained=finalAp-firstAp+apSpent;
 const apRolledBack=awardedAp-apRetained;
 assert(apRetained>=0&&apRolledBack>=0,'AP収支が一致しません');
 zeroXpStreak=outcome==='clear'&&((totals.awardedXp??0)-(firstTotals.awardedXp??0))===0?zeroXpStreak+1:0;
 console.log(JSON.stringify({type:'trip',carry:carryResult,carryProvision:provision,baselineSHA:SHA,runnerSHA,retreatCause,bountyPolicy,bountyChoices,seedTag,effectMode,profile,recoveryPolicy,routePrep,stopTarget,branchLineage,trip,accuracy,policy,tactics,progression,recommendationEvery,earlyAdvanceMargin,repeatClearedRank,retryDecay,routePolicy:'discovery-frontier',discoveryProgress,site:node.id,star,outcome,q,correct,battles,won,maxBattle,lootGold,spentEffects:quote.gold+fieldGold,fieldGold,focus,focusMode,departureFee:d.worldRoutes.expeditionFee,apSpent,apRetained,apRolledBack,effects:[...chosen.map(e=>e.key),...(fieldGold?['offense_refresh']:[])],diagnostics,startGold:firstGold,startAp:firstAp,startLvs:firstLv,startWeaponStars:firstGear,startGearStock:firstInventory,endGearStock:session.game.storage.gear.length,goldDelta:s.gold-firstGold,awardedXp:(totals.awardedXp??0)-(firstTotals.awardedXp??0),awardedAp,wiped,retainedGear,returnedMaterials,drawnGear:totals.gearLoot-firstTotals.gearLoot,dismantledGear:totals.dismantled-firstTotals.dismantled,materialLoot:diff(firstTotals.materialLoot,totals.materialLoot),materialSpend:diff(firstTotals.materialSpend,totals.materialSpend),dismantleMaterials:diff(firstTotals.dismantleMaterials??{},totals.dismantleMaterials??{}),spentTown:{shop:totals.shop-firstTotals.shop,enhance:totals.enhance-firstTotals.enhance,habitat:totals.habitat-firstTotals.habitat,sales:totals.sales-firstTotals.sales,claims:totals.claims-firstTotals.claims,magicSpend:(totals.magicSpend??0)-(firstTotals.magicSpend??0),magicCrafted:(totals.magicCrafted??0)-(firstTotals.magicCrafted??0)},itemUse:used,materialDelta:matDelta,...s}));
 persist();
 if(campaignStopSatisfied(s,stopTarget))break;
}
console.log(JSON.stringify({type:'summary',baselineSHA:SHA,runnerSHA,config,bountyPolicy,effectMode,profile,recoveryPolicy,routePrep,stopTarget,branchLineage,elapsedSeconds:(Date.now()-startWall)/1000,accuracy,seedTag,policy,tactics,retryDecay,routePolicy:'discovery-frontier',discoveryProgress,trip,...status(),totals,anyStar12BossClear:status().finalBossStar===12,complete:campaignStopSatisfied(status(),stopTarget),cutoff:stopTarget==='first-regional-3'&&status().finalBossStar>=3?'first_star3_regional_boss':stopTarget==='map20-main'&&status().endgameMainCleared?'map20_main_clear':stopTarget==='first-regional-12'&&status().finalBossStar===12?'first_star12_regional_boss':totals.battles>=maxBattles?'battle_limit':'trip_limit'}));
