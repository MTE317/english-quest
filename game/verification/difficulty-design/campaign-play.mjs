import { createGearFlow } from '../growth-step2/gear-flow.mjs';
import { MONSTER_UNLOCK_THRESHOLDS } from '../../js/monster-catalog.js';
import { develop, growthAction, growthCases, growthRetreat, workshopVisit } from '../growth-step1/sim-policy.mjs';
import { withStar2EnemyStats } from '../star2-enemy-stats/pilot.mjs';
// Reproducible campaign using actual game rules; never changes release flags or saves.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../js/csv.js';
import { loadLiveData, loadLiveLearning } from './live-data.mjs';
import { MemoryStorage, readJson, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { LearningStore } from '../../js/storage.js';
import { Scheduler } from '../../js/srs.js';
import { QuestionPicker } from '../../js/picker.js';
import { makePracticeQuestion, DIRECTION } from '../../js/quiz.js';
import { GameSession } from '../../js/save.js';
import { allowedStones, flushPendingLoot, afterBattle, chooseWorldBounty, returnItems, returnToTown, useIncense, useItemOutsideBattle, startNextBattle, startRun, travelWorldExit } from '../../js/dungeon.js';
import { exitChoices, worldEntries } from "../../js/world-journey.js";
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { aptitudeGrade, canEquip, computeStats, equipRecommended, gearDef, maxHp, maxMp, SLOTS } from '../../js/character.js';
import { availableJobs, jobSkills, changeJob, commonBlock, learnCommon, equipBlock, equipSkill, jobChangeFee, learnAndEquipSkill, learnBlock, learnedSkillLevel, usedSkillLevel, unequipSkill, upgradeSkill, upgradeSkillBlock } from '../../js/growth.js';
import { goldJobCandidates, goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { availableAlchemyRecipes, brew, canBrew, dismantle, enhance, enhanceQuote, enchant, reroll } from '../../js/workshop.js';
import { availableStones, enchantPowderCost } from '../../js/workshop-materials.js';
import { buyItem, itemShopStock, sellGear, sellPrice } from '../../js/town.js';
import { drawStudyReward, journalStatus, recordStudy } from '../../js/study-journal.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { guildHabitatOffers, buyGuildHabitat } from '../../js/guild-habitat.js';
import { publicMonsterReward } from '../../js/monster-rewards.js';
import { facilityLevel, workshopEnhanceCap } from '../../js/facilities.js';
import { guildPointBase } from '../../js/guild-points.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { enchantCost, rerollBlockReason } from '../../js/enchantment-roll.js';
import { LOOT_FORMULAS } from '../../js/loot.js';
import { installIntroEquipmentTrial } from '../../js/intro-equipment-trial.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { spendRoleAp } from '../star3-natural-entry/skills-pilot.mjs';
import { equipAltarDefense, orionTacticalAction } from '../star3-natural-entry/altar-defensive-loadout.mjs';
const publicAudit=process.argv.includes('--public-audit');
const equipmentAudit=process.argv.find(x=>x.startsWith('--equipment-audit='))?.split('=')[1];
// A/B arms reproduce their declared controls after the equipment launch as well.
const star2StatsPilot=process.argv.includes('--star2-stat-pilot');
assert(!star2StatsPilot||publicAudit&&!equipmentAudit,'★2 stats pilot uses live equipment and campaign rules');
const liveData=await loadLiveData({publishEquipment:!equipmentAudit});
if(process.argv.includes('--legacy-enemy-stats')) delete liveData.encounterStatPreview;
const step2Xp=process.argv.find(x=>x.startsWith('--step2-xp='))?.split('=')[1];
assert(!step2Xp||publicAudit&&!equipmentAudit&&!star2StatsPilot,'STEP2 uses public rules without other balance pilots');
const xpTrial=step2Xp?await import('../growth-step2/xp-variants.mjs'):null;
const step25Reference=process.argv.includes('--step25-reference');
assert(!step25Reference||['A','C','P'].includes(step2Xp),'STEP2.5 uses the historical A/C or smooth C-prime');
const xpInput=step25Reference?(await import('../growth-step25/reference.mjs')).xpReference(liveData):liveData;
const data=xpTrial?xpTrial.xpVariantData(xpInput,step2Xp):(star2StatsPilot?withStar2EnemyStats(liveData):liveData);
if(equipmentAudit){
 assert(publicAudit && ['current','weight','refresh'].includes(equipmentAudit),'choose current, weight or refresh in the public campaign');
 assert(!data.introEquipmentTrial,'A/B analysis starts from the explicit unpublished equipment control');
 if(equipmentAudit==='weight') data.balance.equipment_weight.enabled=true;
 if(equipmentAudit==='refresh'){
  const enabled=name=>({...readJson(name),enabled:true});
  installIntroEquipmentTrial(data,enabled('intro_equipment_trial.json'),
   [2,3,4,5,6,7].map(star=>enabled(`star${star}_equipment_trial.json`)),
   enabled('cloak_accessory_equipment_trial.json'));
  assert.equal(data.introEquipmentTrial.rows.size,758);
 }
}
const latePrepAudit=publicAudit&&process.argv.includes('--public-sector-prep');
const lateCounterAudit=publicAudit&&process.argv.includes('--public-sector-counter');
const catalog=publicAudit?await loadLiveLearning():null;
const learningWeights=data.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};
// Opt in to the release implementation only when the data and engine include it.
if(!publicAudit&&data.balance.late_boss_basic_scopes)
 data.balance.late_boss_basic_scopes.enabled=process.argv.includes('--live-late-boss-scope');
if(!publicAudit&&data.balance.orion_basic_scope)
 data.balance.orion_basic_scope.enabled=process.argv.includes('--live-orion-scope');
if(!publicAudit&&data.balance.thundercrest_basic_scope)
 data.balance.thundercrest_basic_scope.enabled=process.argv.includes('--live-thundercrest-scope');
// Candidate comparisons deliberately turn off the live route rule and apply
// only their selected scenario. The live check opts back into the exact path.
if(!publicAudit&&data.balance.forest_gate_approach&&!process.argv.includes('--live-forest-gate'))
 data.balance.forest_gate_approach.enabled=false;
// Verification-only control: freshly started expeditions use the prior weights.
if(!publicAudit&&process.argv.includes('--legacy-ordinary-rarity'))delete data.balance.loot_refresh.rarityFirst.ordinaryWeights;

assert.equal(data.balance.loot_refresh.rarityFirst.enabled,true);
assert.equal(data.balance.equipment_economy.starStones.enabled,true);
const study=readJson('study_rewards.json');
const checkpoints=[15,20,30,40,50];
const args=process.argv.slice(2);
const get=(name,otherwise)=>args.find(x=>x.startsWith('--'+name+'='))?.split('=')[1]??otherwise;
const perCase=Number(get('samples',8)), limit=Number(get('battles',300)), seedStart=Number(get('seed-start',1));
assert(Number.isSafeInteger(seedStart)&&seedStart>=1);
assert.ok(Number.isSafeInteger(perCase)&&perCase>=1&&Number.isSafeInteger(limit)&&limit>=1);
const gearFlowMode=get('step2-gear-flow','off');
assert.ok(['off','observe','early-feather','prepared-feather','bank-cleared'].includes(gearFlowMode),'bad --step2-gear-flow');
assert.ok(gearFlowMode==='off'||publicAudit,'gear flow requires the public campaign');
const traceEntry=process.argv.includes('--trace-entry');
const starEntrySnapshots = new Set(String(get('star-entry-snapshots', '')).split(',').filter(Boolean).map(Number));
assert([...starEntrySnapshots].every(star => Number.isInteger(star) && star >= 1 && star <= 7), 'invalid snapshot ★');
assert(!starEntrySnapshots.size || publicAudit, 'star snapshots must use the actual release campaign');

if(args.includes('--equipment-entry-snapshots'))assert(equipmentAudit&&limit<=30,'entry snapshot diagnostics are bounded to 30 fights');
const traceProgression=process.argv.includes('--trace-progression');
const traceNamedLoot=process.argv.includes('--trace-named-loot');
const traceFinalSupport=process.argv.includes('--trace-final-support');
const traceBossState=process.argv.includes('--trace-boss-state');
const base={rate:.8,hours:0,incense:true,craft:true,jobs:true,recovery:true};
const roleApPalace={...base,supply:true,districtPrep:true,districtDarkWard:true,palaceTownPrep:true,palaceWaterWard:true,map3RoleAp:true};
const altarTwo={...roleApPalace,altarPrep:true,altarCounter:true,orionBasicTargets:2};
const caelothPrep={...altarTwo,caelothPrep:true};
const caelothTwo={...caelothPrep,caelothBasicTargets:2};
const laterScope={...caelothTwo,orthezBasicTargets:2};
const laterCommon={...laterScope,commonPassives:true};
const finalPrep={...laterCommon,azravelPrep:true};
const cases={
 ...growthCases,
 public65:{...base,supply:true,rate:.65}, public80:{...base,supply:true}, public95:{...base,supply:true,rate:.95},
 base, rate60:{...base,rate:.6}, rate100:{...base,rate:1},
 journal1:{...base,hours:1}, journal2:{...base,hours:2},
 noIncense:{...base,incense:false}, unenhanced:{...base,craft:false}, fixedJobs:{...base,jobs:false},
 prepared:{...base,min:20,supply:true},preparedJournal1:{...base,min:20,supply:true,hours:1},preparedJournal2:{...base,min:20,supply:true,hours:2},prepared100:{...base,min:20,supply:true,rate:1}, xpPilot:{...base,supply:true,xpPilot:true}, supplyOnly:{...base,supply:true}, gateLight:{...base,supply:true,gateLight:true}, bulkBasicSingle:{...base,supply:true,bulkBasicSingle:true}, bulkStr15:{...base,supply:true,bulkStr15:true},
 bulkSingleXpStar2Plus25:{...base,supply:true,bulkBasicSingle:true,xpStar2Multiplier:1.25},
 map3RoleAp:{...base,supply:true,map3RoleAp:true},
 map3LvBand:{...base,supply:true,map3LvBand:true},
 map3Both:{...base,supply:true,map3RoleAp:true,map3LvBand:true},
 districtPrep:{...base,supply:true,districtPrep:true},
 districtDarkWard:{...base,supply:true,districtDarkWard:true},
 districtPrepWard:{...base,supply:true,districtPrep:true,districtDarkWard:true},
 palaceTownPrep:{...base,supply:true,districtPrep:true,districtDarkWard:true,palaceTownPrep:true},
 palaceWaterWard:{...base,supply:true,districtPrep:true,districtDarkWard:true,palaceTownPrep:true,palaceWaterWard:true},
 palaceRoleAp:roleApPalace,
 ridgeThunder:{...roleApPalace,ridgeThunder:true},
 ridgeEarth:{...roleApPalace,ridgeEarth:true},
 ridgeEarthThunder:{...roleApPalace,ridgeEarth:true,ridgeThunder:true},
 ridgeBasic2:{...roleApPalace,ridgeBasicTargets:2},
 ridgeBasic1:{...roleApPalace,ridgeBasicTargets:1},
 altarPrep:{...roleApPalace,altarPrep:true},
 altarCounter:{...roleApPalace,altarPrep:true,altarCounter:true},
 altarShield:{...roleApPalace,altarPrep:true,altarCounter:true,altarShield:true},
 altarShieldBasicTwo:{...roleApPalace,altarPrep:true,altarCounter:true,altarShield:true,orionBasicTargets:2},
 altarBasicOne:{...roleApPalace,altarPrep:true,altarCounter:true,orionBasicTargets:1},
 altarBasicTwo:altarTwo,
 caelothPrep,
 caelothTwo,
 caelothCommon:{...caelothPrep,commonPassives:true},
 caelothTwoCommon:{...caelothTwo,commonPassives:true},
 orthezTwo:laterScope,
 lateCommon:laterCommon,
 finalPrep,
 finalTiming:{...finalPrep,azravelBasicTargets:2,azravelSweepFrom:3},
 finalTiming90:{...finalPrep,azravelBasicTargets:2,azravelSweepFrom:3,azravelMag:.9},
 finalAffinityPrep:{...finalPrep,azravelAffinity:true},
 finalAffinityMain:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null},
 finalAffinityMain65:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null,rate:.65},
 finalAffinityTiming65:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null,rate:.65,azravelBasicTargets:2,azravelSweepFrom:3},
 finalAffinityMain95:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null,rate:.95},
 finalAffinityMainFixed:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null,jobs:false},
 finalAffinityStock:{...finalPrep,azravelAffinity:true,orionBasicTargets:null,caelothBasicTargets:null,orthezBasicTargets:null,finalStockDetours:3,favorSalvage:true},
 finalAffinityTiming:{...finalPrep,azravelAffinity:true,azravelBasicTargets:2,azravelSweepFrom:3},
 lateRate65:{...laterCommon,rate:.65},
 lateRate95:{...laterCommon,rate:.95},
 lateFixedJobs:{...laterCommon,jobs:false},
 lateJournal1:{...laterCommon,hours:1},
 lateSalvage:{...laterCommon,favorSalvage:true},
 caelothTwoMag85:{...caelothTwo,caelothMag:.85},
 palaceRoleApNoWater:{...base,supply:true,districtPrep:true,districtDarkWard:true,palaceTownPrep:true,map3RoleAp:true},
 palaceStocked:{...base,supply:true,districtPrep:true,districtDarkWard:true,palaceTownPrep:true,palaceWaterWard:true,palaceStocked:true},
 nerisBasic2:{...base,supply:true,nerisBasic2:true},
 nerisMag85:{...base,supply:true,nerisMag85:true},
 bulkSingleXpLateStar2Plus50:{...base,supply:true,bulkBasicSingle:true,xpStar2Multiplier:1.5,lateStar2Only:true},
 xpStar2Plus50:{...base,supply:true,xpStar2Plus50:true}, bulkSingleXpStar2Plus50:{...base,supply:true,bulkBasicSingle:true,xpStar2Plus50:true},

};
// Experiment only: keep the live formation and combat stats, replace only the
// enemy level before the action/reward path. Never write this to a game master.
const levelPilot=get('level-pilot','off');
assert(['off','clamped_level','spread_level'].includes(levelPilot));
const levelRows = parseCsv(readFileSync(new URL('../enemy-band-phase1/placements.csv',import.meta.url),'utf8')).rows;
const levelsFor = key => new Map(levelRows.map(row=>[row.site+'|'+row.id,Number(row[key])]));
const experimentLevels = levelPilot==='off' ? null : levelsFor(levelPilot);
const map3Levels = levelsFor('spread_level');
const traceSitesArg=String(get('trace-sites','')).split(',').filter(Boolean);
const snapshotSitesArg=String(get('snapshot-sites','')).split(',').filter(Boolean);
const repeatSnapshots=args.includes('--snapshot-repeat');
const tracedSites = new Set(['map3_drowned_quarter','map3_ocean_palace',...traceSitesArg]);
assert(!traceSitesArg.length||traceEntry,'--trace-sites requires --trace-entry');
const rules=get('rules','combined');
assert(['current','lineup','mnd','combined'].includes(rules));
if(publicAudit)assert.equal(rules,'combined','public audit does not disable live rules');
if(['current','mnd'].includes(rules))data.dropRefreshRoleIdentityVersion=1;
if(rules!=='combined')data.extraNamedDrops=null;
if(['current','lineup'].includes(rules)&&data.affixV2?.randomMnd)
  data.affixV2.randomMnd.enabled=false;
const selected=String(get('case',['base','journal1','journal2'].join(','))).split(',');
assert.ok(!selected.some(x=>x in growthCases)||publicAudit,'growth cases require --public-audit');
assert.ok(selected.every(x=>x in cases));
if(publicAudit)assert.ok(selected.every(x=>['public65','public80','public95',...Object.keys(growthCases)].includes(x)), 'choose explicit public cases');
const categories={mana:/^mana_star_/,stone:/^enhancement_stone_(?:star_)?\d+$/,fragment:/^enhancement_stone_fragment_/,powder:/^enchant_powder$/,essence:/^essence_/};
const add=(m,k,x)=>{if(x)m[k]=(m[k]??0)+x;};
function stock(g) { return Object.fromEntries(Object.entries(categories).map(([k,re])=>[k,Object.entries(g.storage.materials).filter(([id])=>re.test(id)).reduce((n,[,x])=>n+x,0)])) }
// One standard reference boss per ★. Gram remains the early introductory objective.
// Verification-only later ★2 sites: not the initial Sluice/White Quarry.
const lateStar2=new Set(['map2_old_catacombs','map2_misty_marsh','map2_stoneguard_pass','map2_blue_crystal_cave']);
const goalIds=['map1_well','map2_stoneguard_pass','map2_forest_king_gate','map3_ocean_palace','map4_thundercrest','map4_firmament_altar','map5_sector_zero'];
const branchAudit=publicAudit&&args.includes('--public-branches');
// MAP3/4/5 open from MAP1 side routes; do not make the Forest King a fake gate.
const routeGoals=branchAudit?['map1_well','map2_sluice_ruins','map2_white_quarry','map3_wave_shore',
 'map3_seabreeze_cliffs','map4_ash_foothills','map5_transport','map5_autonomous_district','map5_corrosion_lab','map5_sector_zero']:goalIds;
const reachedGoal=(r,index)=>r.dungeonId===routeGoals[index]&&(r.bossDefeated||!byId.get(r.dungeonId).bossId);
const prerequisites=new Map([
 ['map2_stoneguard_pass','map_stone_2'],
 ['map3_ocean_palace','map_stone_3'],
 ['map4_thundercrest','map_stone_4'],
 ['map5_sector_zero','map_stone_5'],
]);
const nodes=new Map(data.worldRoutes.nodes.map(n=>[n.key,n]));
const byId=new Map(data.worldRoutes.nodes.map(n=>[n.id,n]));
assert.ok(traceSitesArg.every(site=>byId.has(site)),'unknown traced site');
assert.ok(snapshotSitesArg.every(site=>byId.has(site)),'unknown snapshot site');
const baseOrdinary=new Map();
for(const n of data.worldRoutes.nodes){
 const slots=(n.habitat??[]).filter(e=>{
  const m=data.monsters.get(e.id), role=data.monsterMaterialDrops?.drops.get(e.id)?.role;
  return !m?.isBoss && (!e.season||e.season==='all') && !e.seasons?.length && !['seasonal','bounty','midboss','regionalBoss','optionalBoss','strong'].includes(role);
 });
 const ids=baseOrdinary.get(n.rank)??new Set();
 for(const e of slots)ids.add(e.id);
 baseOrdinary.set(n.rank,ids);
}
const campaignCatalog = Object.fromEntries(Array.from({length:7},(_,i)=>{
 const star=i+1, ids=data.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending)
   .flatMap(n=>n.habitat?.map(e=>e.id)??[...n.pool,n.bossId]);
 return [star,[...new Set(ids.filter(id=>data.monsters.has(id)))].sort()];
}));
function plan(g,target,from=null,season=null){
 const starts=from?[{node:from,stone:null,path:[from.key]}]:
  (g.worldJourney?.stones??[]).flatMap(stone=>worldEntries(data,g,stone).map(node=>({node,stone,path:[node.key]})));
 const pathFightCount=key=>data.dungeonFloors.filter(f=>f.dungeonId===nodes.get(key)?.id).reduce((z,f)=>z+f.battles,0);
 const q=starts.map(p=>({...p,score:pathFightCount(p.node.key)})), seen=new Set();
 while(q.length){
  q.sort((a,b)=>a.score-b.score||a.node.key.localeCompare(b.node.key));
  const p=q.shift();
  if(seen.has(p.node.key))continue;
  seen.add(p.node.key);
  if([p.node.key,p.node.id].includes(target))return p;
  for(const e of p.node.exits??[]){
   if(e.seasons?.length&&season&&!e.seasons.includes(season))continue;
   if((e.clears??[]).some(id=>!g.cleared?.[nodes.get(id)?.id??id])||(e.flags??[]).some(flag=>!g.worldFlags?.[flag]))continue;
   if(e.to===target)return {...p,path:[...p.path,e.to]};
   const n=nodes.get(e.to);
   if(n&&!n.pending&&(!n.seasons?.length||!season||n.seasons.includes(season)))q.push({...p,node:n,path:[...p.path,n.key],score:p.score+pathFightCount(n.key)});
  }
 }
 return null;
}

function campaign(opts, seed) {
 const storage=new MemoryStorage();
 let s=new GameSession({storage});
 const rng=seededRng(seed^0x948219cf), workshopRng=equipmentAudit?seededRng(seed^0x8073fa49):rng, answer=seededRng(seed^0x1e64c297), studyRng=seededRng(seed^0xda588b65);
 s.startNew(createNewGame(data,defaultPartySpecs(data)));
 const initGold=s.game.gold, startingAp=s.game.party.map(m=>m.ap);
 const gearFlow=gearFlowMode==='off'?null:createGearFlow(data,gearFlowMode);
 const lex=catalog?.lexicon;
 const scheduler=publicAudit?new Scheduler(readJson('srs.json')):null;
 const studyStore=publicAudit?new LearningStore(storage):null;
 const lesson=publicAudit?allowedStones(lex)[0].id:'00';
 const wordRng=seededRng(seed^0x912dd284);
 // Two expeditions per model study day (fixed synthetic clock, not measured user time).
 let learningNow=Date.UTC(2026,11,12,4);
 const a={battles:0,trips:0,wins:0,wipes:0,asked:0,firstGrass:null,firstGear:0,ordinary:{count:0,questions:0,rounds:0},gram:{count:0,wins:0,questions:0,rounds:0},found:0,carries:0,eligible:0,equipped:0,sold:0,dismantled:0,firstSix:null,firstUnlock:null,firstStar2:null,changedUse:0,visitedRanks:{},snapshots:{},economy:{},halt:null,originSpan:[]};
 const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();
 let target=0, targetFails=0, restocks=0, lastFail='', currentGoal='', path=[];
 const line=[], starFights={}, times={}, chapterFailures={};
 a.retreats=0; a.gateBattles=[];
 if(publicAudit){a.publicAudit={firstUpdate:null,firstUpdateByStar:{},bosses:[],reloads:[],visits:[]};
  assert.equal(Boolean(s.game.introEquipmentTrial),equipmentAudit==='refresh'||(!equipmentAudit&&Boolean(data.introEquipmentTrial?.publicRelease)),
   'new saves must match the chosen equipment A/B arm or the public release');}
 if(equipmentAudit)a.equipmentAudit={firstRetained:{},firstRefreshedEquip:{},upgrades:[],weightDiffs:[],spendByMaterial:{},firstBossGear:{},lastWeight:[]};
 const equipmentRow=gear=>{
  if(!gear)return null;
  const def=gearDef(data,gear);
  return {id:gear.id,uid:gear.uid,star:def.star,slot:def.slot,rarity:gear.rarity,enh:gear.enh,refreshed:Boolean(gear.introEquipmentTrial)};
 };
 a.starFights=starFights;a.milestones={};a.byStar={};a.route=line;a.chaptersFailed=chapterFailures;
 const track=(kind,fn)=>{
  const g=s.game, before=stock(g), gold=g.gold;
  const materials=equipmentAudit&&kind==='enhance'?structuredClone(g.storage.materials):null;
  const x=fn(), after=stock(s.game);
  if(materials)for(const [id,n] of Object.entries(materials))
   add(a.equipmentAudit.spendByMaterial,id,n-(s.game.storage.materials[id]??0));
  const m=a.economy[kind]??={};
  add(m,'gold',s.game.gold-gold);
  for(const k of Object.keys(before))add(m,k,after[k]-before[k]);
  return x;
 };
 const saved=()=>{
  const g=s.game;
  const heroWeapons=g.party.map(m=>{const x=m.equip.weapon;return x?{id:x.id,star:gearDef(data,x).star,rarity:x.rarity,enh:x.enh}:null;});
  return {ap:g.party.map(m=>m.ap), levels:g.party.map(m=>m.lv), xp:g.party.map(m=>m.xp), questions:a.asked,
   diaryHours:(journalStatus(g,study).total??0)/60, diaryDraws:g.studyJournal?.draws?.length??0,
   enhanced:heroWeapons.reduce((n,x)=>n+(x?.enh??0),0), weapons:heroWeapons,
   fame:g.rankPoints??0, stones:[...g.worldJourney?.stones??[]],
   conditions:Object.fromEntries([...baseOrdinary].map(([star,ids])=>[star,[1,3,5].map(k=>[...ids].filter(id=>(g.catalog?.defeats?.[id]??0)>=k).length/Math.max(1,ids.size))])),
   gold:g.gold, pendingGold:s.run?.earned.gold??0, pendingGear:s.run?.backpack.gear.length??0,stock:stock(g),economy:structuredClone(a.economy),rank:g.rank,level:g.party[0].lv,
   gearAboard:g.party.map(m=>Object.values(m.equip).filter(x=>x&&gearDef(data,x).star>0).length),catalog:g.catalog?.gear?.length??0, monsterCatalog:g.catalog?.monsters?.length??0,
   trips:a.trips, wins:a.wins, wipes:a.wipes, gearCarried:a.carries, gearEquipped:a.equipped};
 };
 const entrySnapshot=(b,node)=>({
  battle:a.battles+1, site:node.id, floor:s.run.floor, star:node.rank, questions:a.asked, correct:a.correct,
  trips:a.trips, wins:a.wins, wipes:a.wipes, retreats:a.retreats, gold:s.game.gold, rank:s.game.rank,
  ...(opts.profile?growthState():{}),
  ...(step2Xp?{step2Stats:step2Stats()}:{}),
  foes:b.enemies.map(e=>({id:e.monsterId,level:e.lv})),
  party:s.game.party.map(m=>({
   job:m.job, lv:m.lv, xp:m.xp, ap:m.ap, hp:m.hp, mp:m.mp, maxHp:maxHp(data,m), maxMp:maxMp(data,m),
   equipment:Object.fromEntries(Object.entries(m.equip).filter(([,x])=>x).map(([slot,x])=>[slot,{
    id:x.id, star:gearDef(data,x).star, rarity:x.rarity, enh:x.enh, affixes:structuredClone(x.affixes??{})
   }])),
   learned:Object.fromEntries(m.learned.filter(id=>data.skills.has(id)).map(id=>[id,learnedSkillLevel(m,data.skills.get(id))])),
   equippedSkills:Object.fromEntries([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),m.loadout?.ultimate]
    .filter(id=>id&&data.skills.has(id)).map(id=>[id,usedSkillLevel(m,data.skills.get(id))]))
  }))
 });
 if(step2Xp)a.step2={checkpoints:[],byStar:{}};
 function step2Stats(){
  return s.game.party.map(m=>{
   const stats=computeStats(data,m);
   return {lv:m.lv,xp:m.xp,hp:maxHp(data,m),mp:maxMp(data,m),str:stats.str,mag:stats.mag,mnd:stats.mnd};
  });
 }
 if(opts.profile){
  a.policy={apSpent:0,crafted:0,brewed:0,jobUnlock:0,jobChange:0,defends:0};
  a.growth={earnedAp:s.game.party.map(()=>0),earnedXp:s.game.party.map(()=>0),
   catalog:Object.fromEntries(Object.entries(campaignCatalog).map(([star,ids])=>[star,{
    total:ids.length,requiredPerId:MONSTER_UNLOCK_THRESHOLDS.drops,milestones:{25:null,50:null,75:null,100:null},completed:0
   }]))};
 }
 function growthState(){
  return {earnedAp:[...a.growth.earnedAp],earnedXp:[...a.growth.earnedXp],spentAp:a.policy.apSpent,
   stock:stock(s.game),pendingGold:s.run?.earned.gold??0};
 }
 function captureCatalog(){
  const g=s.game;
  for(const [star,ids] of Object.entries(campaignCatalog)){
   const row=a.growth.catalog[star];
   row.completed=ids.filter(id=>(g.catalog?.defeats?.[id]??0)>=row.requiredPerId).length;
   for(const p of [25,50,75,100])if(ids.length&&!row.milestones[p]&&row.completed*100>=p*ids.length){
    row.milestones[p]={battle:a.battles,trips:a.trips,questions:a.asked,levels:g.party.map(m=>m.lv),
     availableAp:g.party.map(m=>m.ap),...growthState(),gold:g.gold,
     weapons:g.party.map(m=>equipmentRow(m.equip.weapon))};
   }
  }
 }
 if(traceEntry){a.firstByStar={};a.firstByMap={};a.firstReferenceBoss={};a.correct=0;a.lateTrace=[];}
 if(traceBossState||snapshotSitesArg.length)a.bossStates=[];
 if(traceNamedLoot)a.namedLoot={drops:[],retained:[]};
 const namedItems=gear=>(gear??[]).filter(item=>gearDef(data,item)?.unique).map(({uid,id,rarity})=>({uid,id,rarity}));
 const captureRank=()=>{
  if(!traceProgression)return;
  const g=s.game;
  a.visitedRanks[g.rank]??={battle:a.battles,questions:a.asked,trips:a.trips,fame:g.rankPoints??0,
   workshop:facilityLevel(data,g,'workshop'),enhanceCap:workshopEnhanceCap(data,g),
   alchemy:facilityLevel(data,g,'alchemy'),shop:facilityLevel(data,g,'item_shop')};
 };
 captureRank();
 const activeSlots=()=>s.game.party.flatMap(m=>Object.values(m.equip)).filter(Boolean);
 const usable=(item,party=s.game.party)=>party.some(m=>SLOTS.some(slot=>canEquip(data,m,slot,item).ok));
 function town() {
  const g=s.game;
  recoverTownParty(data,g,s.run);
  // Compare gear with recommendation routine; no duplicate items across members.
  if(opts.jobs&&!a.firstUnlock&&a.trips>=1&&g.gold>=4500){
   const open=new Set(availableJobs(data,g).map(j=>j.id));
   const candidate=g.storage.gear.filter(x=>gearDef(data,x).slot==='weapon'&&!g.party.some(m=>['S','A'].includes(aptitudeGrade(data,m.job,gearDef(data,x)))))
     .sort((x,y)=>gearDef(data,y).star-gearDef(data,x).star||x.uid-y.uid).flatMap(item=>
      goldJobCandidates(data).filter(j=>!open.has(j.id)&&goldJobUnlockFee(data,j.id)===3000&&['S','A'].includes(aptitudeGrade(data,j.id,gearDef(data,item)))).map(job=>({item,job})))[0];
   // Rotate the thief only; preserve tank, white mage and main attacker.
   if(candidate){
    const before=new Set(g.storage.gear.filter(x=>g.party.some(m=>['S','A'].includes(aptitudeGrade(data,m.job,gearDef(data,x))))).map(x=>x.uid));
    track('unlock',()=>unlockJob(data,g,candidate.job.id));
    track('changeJob',()=>changeJob(data,g,3,candidate.job.id));
    a.changedUse=g.storage.gear.filter(x=>!before.has(x.uid)&&['S','A'].includes(aptitudeGrade(data,candidate.job.id,gearDef(data,x)))&&canEquip(data,g.party[3],'weapon',x).ok).length;
    a.firstUnlock=a.battles;
   }
  }
  if(opts.ridgeEarth&&g.worldJourney.stones.includes('map_stone_4')){
   const index=3, m=g.party[index], job='elementalist';
   if(m.job!==job){
    const opened=availableJobs(data,g).some(j=>j.id===job);
    const unlockFee=opened?0:goldJobUnlockFee(data,job);
    if(unlockFee!==null&&g.gold>=500+unlockFee+jobChangeFee(data,m,job)){
     if(!opened)track('ridgeEarthUnlock',()=>unlockJob(data,g,job));
     if(availableJobs(data,g).some(j=>j.id===job))track('ridgeEarthSwitch',()=>changeJob(data,g,index,job));
    }
   }
   if(m.job===job)for(const id of ['elementalist_A04','elementalist_A05']){
    const skill=data.skills.get(id);
    if(!m.learned.includes(id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,id);
    if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
    if(learnedSkillLevel(m,skill)<3&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
   }
  }
  if(opts.profile){
   develop(data,g,opts.profile,a.trips,a.policy);
   workshopVisit(data,g,opts.profile,track,workshopRng,a.policy);
  }
  for(const m of g.party){
   const id=m.job+'_A01', skill=data.skills.get(id);
   let core=[id,...(m.job==='white_mage'?['white_mage_A02','white_mage_A03']:[])];
   if(publicAudit){
    const skills=jobSkills(data,m.job,m).filter(rule=>!rule.isFinal&&rule.kind!=='passive');
    const pick=kind=>skills.find(rule=>rule.kind===kind)?.id;
    const slots=m.job==='white_mage'?['heal','heal_all','cure','revive']:['attack','self_buff','attack'];
    core=[...new Set(slots.map((kind,i)=>i===2&&m.job!=='white_mage'
      ? skills.filter(rule=>rule.kind===kind)[1]?.id : pick(kind)).filter(Boolean))];
   }
   for(const skillId of opts.profile?[]:core){
    const rule=data.skills.get(skillId);
    if(rule&&!m.learned.includes(skillId)&&!learnBlock(data,m,rule))learnAndEquipSkill(data,m,skillId);
    if(rule&&m.learned.includes(skillId)&&!upgradeSkillBlock(data,m,rule))upgradeSkill(data,m,skillId);
   }
   if(equipmentAudit&&m.equipmentWeightGeneration){
    const amended={...data,balance:{...data.balance,equipment_weight:{
     ...data.balance.equipment_weight,caps:{...data.balance.equipment_weight.caps,[m.job]:999}
    }}};
    const twin=structuredClone(g), shadow=twin.party.find(x=>x.id===m.id);
    equipRecommended(amended,twin,shadow);
    const withCap=equipmentWeight(data,shadow);
    const before=Object.fromEntries(Object.entries(m.equip).map(([slot,item])=>[slot,equipmentRow(item)]));
    equipRecommended(data,g,m);
    if(withCap?.excess>0){
     const actual=equipmentWeight(data,m);
     const differing=Object.entries(shadow.equip)
      .filter(([slot,gear])=>gear?.uid!==m.equip[slot]?.uid)
      .map(([slot,gear])=>({slot,uncapped:equipmentRow(gear),actual:equipmentRow(m.equip[slot])}));
     if(differing.length)a.equipmentAudit.weightDiffs.push({battle:a.battles,member:m.id,job:m.job,
      excess:withCap.excess,cap:withCap.cap,uncappedTotal:withCap.total,actualTotal:actual.total,differing});
    }
    for(const [slot,gear] of Object.entries(m.equip)){
     const old=before[slot],next=equipmentRow(gear);
     if(old?.enh>0 && next?.enh===0 && next.star===old.star+1)
      a.equipmentAudit.upgrades.push({battle:a.battles,member:m.id,job:m.job,slot,old,next});
    }
   } else {
    const before=equipmentAudit?Object.fromEntries(Object.entries(m.equip).map(([slot,item])=>[slot,equipmentRow(item)])):null;
    equipRecommended(data,g,m);
    if(before)for(const [slot,gear] of Object.entries(m.equip)){
     const old=before[slot],next=equipmentRow(gear);
     if(old?.enh>0 && next?.enh===0 && next.star===old.star+1)
      a.equipmentAudit.upgrades.push({battle:a.battles,member:m.id,job:m.job,slot,old,next});
    }
   }
  }
  if(publicAudit&&!a.battles)assert.ok(g.party.every(m=>m.loadout.actions.length>0),'current-generation starter skills must be equipped');
  if(opts.commonPassives){
   const metrics=a.economy.learnCommon??={};
   for(const m of g.party){
    for(const node of data.commonTree){
     if(commonBlock(data,m,node))continue;
     const before=m.ap;
     learnCommon(data,m,node.id);
     add(metrics,'count',1);
     add(metrics,'ap',m.ap-before);
    }
   }
   // This is a town policy: the legitimate free recovery includes the new HP cap.
   recoverTownParty(data,g,s.run);
  }
  if(opts.map3RoleAp&&g.worldJourney.stones.includes('map_stone_3'))spendRoleAp(data,g);
  for(const item of activeSlots()) {
   if(found.has(item.uid)&&!kept.has(item.uid)){
    kept.add(item.uid);a.equipped++;
    if(equipmentAudit&&item.introEquipmentTrial)
     a.equipmentAudit.firstRefreshedEquip[gearDef(data,item).star]??={battle:a.battles,trip:a.trips,...equipmentRow(item)};
    if(publicAudit){const star=gearDef(data,item).star;
     a.publicAudit.firstUpdateByStar[star]??={battle:a.battles,completedTrips:a.trips,id:item.id,rarity:item.rarity};}
   }
   if(['legendary','artifact','origin'].includes(item.rarity)&&!prestigious.has(item.uid))prestigious.set(item.uid,a.battles);
  }
  if(publicAudit&&a.equipped>0&&!a.publicAudit.firstUpdate)a.publicAudit.firstUpdate={battles:a.battles,trips:a.trips,items:a.equipped,gear:activeSlots().filter(x=>kept.has(x.uid)).map(x=>({id:x.id,rarity:x.rarity,star:gearDef(data,x).star}))};
  const now=new Set(activeSlots().map(x=>x.uid));
  for(const [uid,from] of prestigious)if(!now.has(uid)){a.originSpan.push(a.battles-from);prestigious.delete(uid);}
  if(!a.firstSix&&g.party.every(m=>m.equip.weapon&&gearDef(data,m.equip.weapon).star>0))a.firstSix={battles:a.battles,trips:a.trips};
  // Keep the top reserve of each category; deterministic rotate sale/salvage otherwise.
  const reserve=new Set();
  for(const item of [...g.storage.gear].sort((x,y)=>gearDef(data,y).star-gearDef(data,x).star||y.uid-x.uid)) {
   const def=gearDef(data,item), key=def.kind??def.slot;
   if(!reserve.has(key)){reserve.add(key);continue;}
   if(item.enh>0||item.locked||def.star===0||activeSlots().some(x=>x.uid===item.uid))continue;
   if(!(opts.favorSalvage&&def.star>=5)&&(a.sold+a.dismantled)%2===0){track('sellGear',()=>sellGear(data,g,item.uid));a.sold++;}
   else {track('dismantle',()=>dismantle(data,g,item));a.dismantled++;}
  }
  const info=guildHabitatOffers(data,g).find(x=>x.id===goalIds[target]&&!x.purchased&&x.price&&g.gold>=5000+x.price);
  if(info)track('guildInfo',()=>buyGuildHabitat(data,g,info.id));
  if(opts.districtDarkWard&&g.worldJourney.stones.includes('map_stone_3')){
   const recipes=availableAlchemyRecipes(data,g);
   for(const id of ['resist_dark_2','resist_dark_1']){
    if(g.items[id])break;
    const recipe=recipes.find(r=>r.result===id&&canBrew(data,g,r));
    if(recipe){track('brewDistrictWard',()=>brew(data,g,recipe));break;}
   }
  }
  if(opts.palaceWaterWard&&g.worldJourney.stones.includes('map_stone_3')){
   const recipes=availableAlchemyRecipes(data,g);
   for(const id of ['resist_water_2','resist_water_1']){
    if(g.items[id])break;
    const recipe=recipes.find(r=>r.result===id&&canBrew(data,g,r));
    if(recipe){track('brewPalaceWard',()=>brew(data,g,recipe));break;}
   }
  }
  if(opts.ridgeThunder&&g.worldJourney.stones.includes('map_stone_4')){
   const recipes=availableAlchemyRecipes(data,g);
   for(const id of ['resist_thunder_2','resist_thunder_1']){
    if(g.items[id])break;
    const recipe=recipes.find(r=>r.result===id&&canBrew(data,g,r));
    if(recipe){track('brewRidgeWard',()=>brew(data,g,recipe));break;}
   }
  }
  if(opts.altarCounter&&g.cleared?.map4_thundercrest){
   for(const m of g.party){
    const ids=m.job==='black_mage'?['black_mage_A08','black_mage_A09']:m.job==='knight'?['knight_A10']:[];
    for(const id of ids){
     const skill=data.skills.get(id);
     if(!m.learned.includes(id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,id);
     if(m.learned.includes(id)&&!equipBlock(data,m,skill))equipSkill(data,m,id);
     if(learnedSkillLevel(m,skill)<3&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
    }
    if(ids.length)equipRecommended(data,g,m);
   }
  }
  if(opts.caelothPrep&&g.cleared?.map4_thundercrest){
   const recipes=availableAlchemyRecipes(data,g);
   for(const id of ['resist_light_2','resist_light_1']){
    if(g.items[id])break;
    const recipe=recipes.find(r=>r.result===id&&canBrew(data,g,r));
    if(recipe){track('brewCaelothWard',()=>brew(data,g,recipe));break;}
   }
   for(const m of g.party.filter(x=>x.job==='black_mage')){
    const skill=data.skills.get('black_mage_A02');
    if(!m.learned.includes(skill.id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,skill.id);
    if(m.learned.includes(skill.id)&&!equipBlock(data,m,skill))equipSkill(data,m,skill.id);
    while(m.loadout.actions.includes(skill.id)&&learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))
     upgradeSkill(data,m,skill.id);
   }
  }
  if(opts.azravelPrep&&g.worldJourney.stones.includes('map_stone_5')){
   for(const m of g.party.filter(x=>x.job==='black_mage')){
    const fire=data.skills.get('black_mage_A07'), before=m.ap;
    for(const skill of [data.skills.get('black_mage_A01'),fire]){
     if(!m.learned.includes(skill.id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,skill.id);
     while(m.learned.includes(skill.id)&&learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))
      upgradeSkill(data,m,skill.id);
    }
    if(m.learned.includes(fire.id)&&!m.loadout.actions.includes(fire.id)){
     if(m.loadout.actions.includes('black_mage_A09'))unequipSkill(data,g,m,'black_mage_A09');
     if(!equipBlock(data,m,fire))equipSkill(data,m,fire.id);
    }
    add(a.economy.prepareFinal??={}, 'ap',m.ap-before);
   }
  }
  if(opts.azravelAffinity&&g.worldJourney.stones.includes('map_stone_5')){
   for(const m of g.party){
    const ids={warrior:['warrior_A05','warrior_A04'],black_mage:['black_mage_A04','black_mage_A08']}[m.job];
    if(!ids)continue;
    const [id,replace]=ids, skill=data.skills.get(id),before=m.ap;
    if(!m.learned.includes(id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,id);
    while(m.learned.includes(id)&&learnedSkillLevel(m,skill)<5&&!upgradeSkillBlock(data,m,skill))upgradeSkill(data,m,id);
    if(m.learned.includes(id)&&!m.loadout.actions.includes(id)){
     if(m.loadout.actions.includes(replace))unequipSkill(data,g,m,replace);
     if(!equipBlock(data,m,skill))equipSkill(data,m,id);
    }
    add(a.economy.prepareFinalAffinity??={}, 'ap',m.ap-before);
   }
  }
  if(opts.altarShield&&g.cleared?.map4_thundercrest&&equipAltarDefense(data,g))
   add(a.economy.altarShield??={}, 'prepared',1);
  if(opts.supply){
   const shop=new Map(itemShopStock(data,g).map(row=>[row.item.id,row]));
   const prep=opts.districtPrep&&g.worldJourney.stones.includes('map_stone_3');
   const upgradeStock=(latePrepAudit&&routeGoals[target]==='map5_sector_zero'||opts.palaceStocked&&g.worldJourney.stones.includes('map_stone_3')||opts.altarPrep&&g.cleared?.map4_thundercrest)
    ? [['hi_potion',6],['hi_ether',5],['healing_incense',3]] : [];
   const statusStock=lateCounterAudit&&['map5_corrosion_lab','map5_sector_zero'].includes(routeGoals[target])
    ? [['throat_drop',6],['blood_salve',8]] : [];
   for(const [id,goal] of [['potion',prep?10:8],['ether',prep?8:5],['revive_salts',prep?5:2],['return_feather',1],...upgradeStock,...statusStock]){
    const offer=shop.get(id);
    if(!offer)continue;
    const price=offer.price;
    const n=Math.min(Math.min(goal,LOOT_FORMULAS.item_max)-(g.items[id]??0),Math.floor((g.gold-500)/price));
    if(n>0)track('buyItems',()=>buyItem(data,g,id,n));
   }
  }
  if(opts.craft){
   const chosen=g.party.map(m=>m.equip.weapon).filter(Boolean).sort((x,y)=>x.enh-y.enh);
   const wanted=data.ranks.find(r=>r.id===g.rank)?.facilityCap??1;
   for(const item of chosen){
    const q=enhanceQuote(data,g,item);
    if(q?.unlocked&&item.enh<(target>=2?5:3)&&g.gold-q.price>=500&&wanted>=1&&availableStones(g,q.stone)>=q.stone.count
       &&(!q.basicMaterials||q.basicMaterials.options.length))track('enhance',()=>enhance(data,g,item,workshopRng));
   }
   const mode=a.trips%3===0?'full':'value';
   const first=chosen.find(item=>Object.keys(item.affixes??{}).length&&item.dropRarityGeneration
     &&g.gold>=enchantCost(data,gearDef(data,item),mode)
     &&(g.storage.materials.enchant_powder??0)>=enchantPowderCost(data,mode));
   if(first){
    const valid=Object.keys(first.affixes).find(key=>!rerollBlockReason(data,gearDef(data,first),first,key));
    if(a.trips%3===0)track('enchant',()=>enchant(data,g,first,null,workshopRng));
    else if(valid)track('reroll',()=>reroll(data,g,first,valid,workshopRng));
   }
  }
  gearFlow?.prepareFeather(s.game,{battle:a.battles,trip:a.trips},track);
  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});
  return true;
 }
 function journal(){
  if(!opts.hours)return;
  // One model day is two departures, regardless of how many fights each contains.
  const day=Math.floor((a.trips-1)/2);
  if((a.trips-1)%2!==0)return;
  const date=new Date(Date.UTC(2025,0,day+1)).toISOString().slice(0,10);
  recordStudy(s.game,study,{date,category:study.categories[0],minutes:60*opts.hours},date);
  while(journalStatus(s.game,study).available)track('study',()=>drawStudyReward(s.game,data,study,'stone',studyRng));
 }
 function settle(item=null){
  const bag=s.run.backpack;
  const when=gearFlow?{battle:a.battles,trip:a.trips,site:s.run.dungeonId,floor:s.run.floor,star:byId.get(s.run.dungeonId)?.rank}:null;
  if(traceNamedLoot)a.namedLoot.retained.push(...namedItems(bag.gear).map(item=>({...item,trip:a.trips,battle:a.battles})));
  if(equipmentAudit)for(const item of bag.gear){
   const row=equipmentRow(item);
   a.equipmentAudit.firstRetained[row.star]??={battle:a.battles,trip:a.trips,...row};
  }
  for(const item of bag.gear){a.carries++;found.add(item.uid);if(usable(item))a.eligible++;known.add(item.id);}
  const memo=a.economy.battleRewards??={};
  add(memo,'gold',s.run.earned.gold??0);
  for(const [key,re] of Object.entries(categories))add(memo,key,Object.entries(bag.materials).filter(([id])=>re.test(id)).reduce((n,[,q])=>n+q,0));
  const gets2=bag.gear.some(item=>gearDef(data,item).star===2&&usable(item));
  returnToTown(data,s,item);
  gearFlow?.returned(s.game,bag.gear,when,item??'clear');
  if(gets2&&a.firstWipe&&!a.firstUsableTwoAfterWipe)a.firstUsableTwoAfterWipe={
    battles:a.battles-a.firstWipe.battles,questions:a.asked-a.firstWipe.questions,trips:a.trips-a.firstWipe.trips};
 }
 function targetFind(g){
  if(target>=routeGoals.length)return null;
  const goal=routeGoals[target], stone=prerequisites.get(goal)??(branchAudit?({2:'map_stone_2',3:'map_stone_3',4:'map_stone_4',5:'map_stone_5'}[Number(goal[3])]):null);
  if(stone&&!g.worldJourney.stones.includes(stone))return stone;
  // Register the important leading nodes before taking on their attached bosses.
  const scouts={2:['map2_sluice_ruins','map2_white_quarry'],4:['map3_wave_shore','map3_seabreeze_cliffs'],5:['map4_ash_foothills','map4_scorching_ascent'],7:['map5_transport','map5_sealed_corridor','map5_corrosion_lab']};
  if(branchAudit)return goal;
  const first=(scouts[target+1]??[]).find(id=>!g.cleared?.[id]);
  if(first)return first;
  return goal;
 }
 const restockSite=(g, failed)=>{
  const options=data.worldRoutes.nodes.filter(n=>n.id!==failed&&g.cleared?.[n.id]&&!n.bossId&&n.rank<=Math.min(7,target+1)
    &&g.worldJourney.stones.some(stone=>worldEntries(data,g,stone).some(x=>x.id===n.id)));
  options.sort((x,y)=>y.rank-x.rank||x.key.localeCompare(y.key));
  return options[0]?.id??'map1_grassland';
 };
 let firstSuccessfulGrass=false;
 for(let loops=0;a.battles<limit&&loops<limit*3;loops++){
  town();
  a.trips++;
  journal();
  const g=s.game;
  currentGoal=!firstSuccessfulGrass?'map1_grassland':targetFind(g);
  if(currentGoal==null){a.halt=branchAudit?'branch goals cleared':'all bosses defeated';break;}
  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;}
  if(opts.finalStockDetours&&currentGoal==='map5_sector_zero'&&(a.finalStockDetours??0)<opts.finalStockDetours&&
     g.cleared?.map5_corrosion_lab&&plan(g,'map5_corrosion_lab')){
   currentGoal='map5_corrosion_lab';
   a.finalStockDetours=(a.finalStockDetours??0)+1;
  }
  if(opts.min&&currentGoal===goalIds[target]&&(starFights[target+1]??0)<opts.min){
   const forage=restockSite(g,currentGoal);
   if(byId.get(forage).rank===target+1)currentGoal=forage;
   else if((starFights[target+1]??0)<5&&target===2&&!g.worldJourney.stones.includes('map_stone_3'))currentGoal='map_stone_3';
   else if((starFights[target+1]??0)<opts.min&&target===2&&g.worldJourney.stones.includes('map_stone_3')&&!g.cleared?.map3_wave_shore)currentGoal='map3_wave_shore';
  }
  // Minimal earned preparation, not a granted item: two short detours maximum.
  if(opts.caelothPrep&&currentGoal==='map4_firmament_altar'&&
     !['resist_light_2','resist_light_1'].some(id=>g.items[id])&&(a.caelothWardForages??0)<2&&
     plan(g,'map1_woods')){
   currentGoal='map1_woods';
   a.caelothWardForages=(a.caelothWardForages??0)+1;
  }
  let p=plan(g,currentGoal);
  if(!p){a.halt='no legitimate route to '+currentGoal;break;}
  // The current goal may be a stone, not the first node; start only at a real open entry.
  path=p.path;
  const destination=nodes.get(path[0]);
  let incense;
  if(opts.incense){
   const item='drop_incense_weapon_'+destination.rank;
   const recipe=availableAlchemyRecipes(data,g).find(r=>r.result===item);
   if(!g.items[item]&&recipe&&canBrew(data,g,recipe))track('brew',()=>brew(data,g,recipe));
   if(g.items[item])incense=item;
  }
  learningNow=Date.UTC(2026,11,12+Math.floor((a.trips-1)/2),4);
  let picker=publicAudit?new QuestionPicker({lex,store:studyStore,scheduler,stoneId:lesson,nowMs:learningNow}):null;
  track('departure',()=>startRun(data,s,{dungeonId:destination.id,stoneId:lesson,worldStoneId:p.stone,dropIncenseId:incense,
    seed:(rng()*4294967296)>>>0,quizState:picker?.toState()??{asked:0}}));
  if(incense)add(a.economy.incense??={},incense,1);
  line.push({trip:a.trips,target:currentGoal,depart:destination.id});
  while(s.run&&a.battles<limit){
   if(publicAudit&&(s.run.state==='loot'||s.run.pendingLoot?.length))flushPendingLoot(data,s);
   const r=s.run;
   const gearWhen=gearFlow?{battle:a.battles,trip:a.trips,site:r.dungeonId,floor:r.floor,star:byId.get(r.dungeonId)?.rank}:null;
   if(gearFlow){
    gearFlow.observeBackpack(r,gearWhen);
    const early=gearFlow.chooseFeather(s.game,r,gearWhen);
    if(early){
     settle(early.itemId);
     gearFlow.markEarlyFeather(early,gearWhen);
     a.retreats++;
     line.at(-1).result='gear-retreat';
     break;
    }
   }
   if(r.state==='cleared'){
    const here=byId.get(r.dungeonId);
    const bank=here.id!==currentGoal&&!r.worldFrontier?gearFlow?.chooseClearedBank(s.game,r,gearWhen):null;
    if(bank){
     const choice=plan(s.game,currentGoal,here,r.worldSeason);
     const wanted=choice?.path[1]??path[path.indexOf(here.key)+1];
     const reached=exitChoices(data,s.game,r,r.worldSeason).find(e=>e.open&&!e.town&&e.to===wanted);
     const fresh=reached&&!s.game.worldJourney.visited.includes(reached.to);
     const wouldAdvance=reached&&(reached.target?.entries||fresh&&r.backpack.gear.length<(line.at(-1).advanced?35:18));
     if(wouldAdvance){
      settle();
      gearFlow.markClearedBank(bank,gearWhen);
      line.at(-1).result='gear-bank';
      break;
     }
    }
    if(here.id!==currentGoal && !r.worldFrontier){
     const from=plan(s.game,currentGoal,here,r.worldSeason);
     const wanted=from?.path[1]??path[path.indexOf(here.key)+1];
     const reached=exitChoices(data,s.game,r,r.worldSeason).find(e=>e.open&&!e.town&&e.to===wanted);
     if(reached){
      // A cleared/visited node can be warped to; bank equipment before crossing a difficult next node.
      const newlyVisited=!s.game.worldJourney.visited.includes(reached.to);
      if(reached.target?.entries||(!line.at(-1).advanced && s.run.backpack.gear.length<18 && newlyVisited)){
       travelWorldExit(data,s,reached.direction,r.worldVisit);
       line.at(-1).advanced=reached.to;
       if(s.run.state!=='cleared'||!s.run.worldFrontier)continue;
      }else if(line.at(-1).advanced&&newlyVisited && s.run.backpack.gear.length<35){
       travelWorldExit(data,s,reached.direction,r.worldVisit);
       line.at(-1).advanced=reached.to;
       if(s.run.state!=='cleared'||!s.run.worldFrontier)continue;
      }
     }
    }
    if(currentGoal==='map1_grassland'&&!firstSuccessfulGrass){
     firstSuccessfulGrass=true;
     if(a.trips===1){a.firstGrass=true;a.firstGear=r.backpack.gear.length;}
    }
    if(reachedGoal(r,target)){
     a.milestones[target+1]={node:r.dungeonId, battle:a.battles,trips:a.trips, first:times[r.dungeonId]??null, beforeTown:saved()};
     target++;targetFails=0;
    }
    if(r.worldFrontier)line.at(-1).frontier=r.worldFrontier;
    settle();
    line.at(-1).result='return';
    break;
   }
   const dead=s.game.party.filter(m=>m.hp<=0||m.persist?.includes('petrify')).length;
   const feather=returnItems(data,s.game,r)[0];
   if(feather&&(opts.profile?growthRetreat(data,s.game,r,opts.profile,dead):dead>=3&&r.backpack.gear.length>=3)){
    a.retreats++;
    settle(feather);
    line.at(-1).result='retreat';
    restocks=Math.max(restocks,1);
    break;
   }
   if(opts.supply){
    for(const [i,m] of s.game.party.entries()){
     if(m.hp<=0&&s.game.items.revive_salts)track('useItem',()=>useItemOutsideBattle(data,s.game,'revive_salts',i));
     if(m.hp>0&&m.hp<maxHp(data,m)*.65&&s.game.items.potion)track('useItem',()=>useItemOutsideBattle(data,s.game,'potion',i));
     if(m.hp>0&&m.mp<maxMp(data,m)*.4&&s.game.items.ether)track('useItem',()=>useItemOutsideBattle(data,s.game,'ether',i));
    }
   }
   if(opts.ridgeThunder&&r.dungeonId==='map4_thundercrest'&&[2,4].includes(r.floor)&&r.incense?.element?.key!=='eres:thunder'){
    const id=['resist_thunder_2','resist_thunder_1'].find(id=>s.game.items[id]);
    if(id){track('wardRidge',()=>useIncense(data,s,id));add(a.economy.wardRidge,id,1);}
   }
   if(opts.districtDarkWard&&r.dungeonId==='map3_drowned_quarter'&&[4,6].includes(r.floor)&&!r.incense?.element){
    const id=['resist_dark_2','resist_dark_1'].find(id=>s.game.items[id]);
    if(id){track('wardDistrict',()=>useIncense(data,s,id));add(a.economy.wardDistrict,id,1);}
   }
   if(opts.palaceWaterWard&&r.dungeonId==='map3_ocean_palace'&&[4,6].includes(r.floor)&&r.incense?.element?.key!=='eres:water'){
    const id=['resist_water_2','resist_water_1'].find(id=>s.game.items[id]);
    if(id){track('wardPalace',()=>useIncense(data,s,id));add(a.economy.wardPalace,id,1);}
   }
   if(opts.caelothPrep&&r.dungeonId==='map4_firmament_altar'&&r.floor===6&&r.incense?.element?.key!=='eres:light'){
    const id=['resist_light_2','resist_light_1'].find(id=>s.game.items[id]);
    if(id){track('wardCaeloth',()=>useIncense(data,s,id));add(a.economy.wardCaeloth,id,1);}
   }
   if(latePrepAudit&&r.dungeonId==='map5_sector_zero'&&[5,10].includes(r.floor)) {
    let consumed={};
    const use=(id,i)=>{
     const before=s.game.items[id]??0;
     if(!before)return false;
     track('latePrep',()=>useItemOutsideBattle(data,s.game,id,i));
     if((s.game.items[id]??0)>=before)return false;
     consumed[id]=(consumed[id]??0)+1;return true;
    };
    if(s.game.party.filter(m=>m.hp>0).reduce((n,m)=>n+Math.min(300,maxHp(data,m)-m.hp),0)>=450)
      use('healing_incense',0);
    for(const [i,m] of s.game.party.entries()){
     if(m.hp<=0)use('revive_salts',i);
     for(const ids of [['hi_potion','potion'],['hi_ether','ether']]){
      const needs=()=>ids[1]==='potion'?m.hp<maxHp(data,m)*.82:m.mp<maxMp(data,m)*.7;
      for(const id of ids)while(m.hp>0&&needs()&&use(id,i)){}
     }
    }
    console.error(JSON.stringify({phase:'sector-prep',seed,floor:r.floor,trip:a.trips,battle:a.battles+1,consumed}));
   }
   const preparingZero=opts.azravelPrep&&r.dungeonId==='map5_sector_zero'&&r.floor===10;
   if(preparingZero&&r.incense?.element?.key!=='eres:dark'){
    const id=['resist_dark_2','resist_dark_1'].find(id=>s.game.items[id]);
    if(id){track('wardAzravel',()=>useIncense(data,s,id));add(a.economy.wardAzravel,id,1);}
   }
   const prepSite=opts.districtPrep&&r.dungeonId==='map3_drowned_quarter'||
    opts.palaceTownPrep&&r.dungeonId==='map3_ocean_palace'||opts.altarPrep&&r.dungeonId==='map4_firmament_altar';
   if((opts.palaceStocked&&r.dungeonId==='map3_ocean_palace'||opts.altarPrep&&r.dungeonId==='map4_firmament_altar')&&s.game.items.healing_incense&&
      s.game.party.filter(m=>m.hp>0).reduce((n,m)=>n+Math.min(300,maxHp(data,m)-m.hp),0)>=600)
    track('useItem',()=>useItemOutsideBattle(data,s.game,'healing_incense',0));
   if(preparingZero||prepSite&&[3,6].includes(r.floor)){
    for(const [i,m] of s.game.party.entries()){
     if(m.hp<=0&&s.game.items.revive_salts)track('useItem',()=>useItemOutsideBattle(data,s.game,'revive_salts',i));
     const stocked=preparingZero||opts.palaceStocked&&r.dungeonId==='map3_ocean_palace'||opts.altarPrep&&r.dungeonId==='map4_firmament_altar';
     const hpKit=stocked?['hi_potion','potion']:['potion'];
     const mpKit=stocked?['hi_ether','ether']:['ether'];
     for(const id of hpKit)while(m.hp>0&&m.hp<maxHp(data,m)*.85&&s.game.items[id])track('useItem',()=>useItemOutsideBattle(data,s.game,id,i));
     for(const id of mpKit)while(m.hp>0&&m.mp<maxMp(data,m)*.65&&s.game.items[id])track('useItem',()=>useItemOutsideBattle(data,s.game,id,i));
    }
   }
   if(opts.gateLight&&r.dungeonId===goalIds[2]&&r.floor<=2){
    const row=r.route.find(f=>f.floor===r.floor);
    const f=row?.worldEncounter?.formation;
    if(f)row.worldEncounter={...row.worldEncounter,formation:{...f,counts:{1:70,2:30},patterns:f.patterns.map(p=>
      ({...p,weight:({'12a-2A':40,'12a-2B':10,'12a-2C':5})[p.id]??p.weight}))}};
   }
   const snapshotSite = byId.get(r.dungeonId), snapshotStar = snapshotSite.rank;
   if (starEntrySnapshots.has(snapshotStar) && r.floor === 1 && r.battleIndex === 0) {
    const collected = (a.starEntrySnapshots ??= {})[snapshotStar] ??= {};
    const capture = () => ({ seed, site: snapshotSite.id, star: snapshotStar, season: r.worldSeason, battleNumber:a.battles+1, trip:a.trips, game:structuredClone(s.game), run:structuredClone(r) });
    collected.entry ??= capture();
    if (!collected.updated && s.game.party.some(member => Object.values(member.equip ?? {}).some(gear => gear && gearDef(data, gear)?.star === snapshotStar)))
     collected.updated = capture();
   }
   startNextBattle(data,s);
   if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,publicAudit?'challenge':'skip',s.run.bountyEncounter.instanceId);
   let b=s.run.battle;
   const node=byId.get(r.dungeonId), star=node.rank;
   if (star === 2 && args.includes('--star2-entry-snapshot') && !a.star2EntrySnapshot) {
    a.star2EntrySnapshot = { seed, site: node.id, season: r.worldSeason, game: structuredClone(s.game) };
   }
   if(publicAudit&&!a.publicAudit.visits.some(v=>v.id===node.id))a.publicAudit.visits.push({id:node.id,battle:a.battles+1,trip:a.trips,season:r.worldSeason});
   const map3Trial=opts.map3LvBand&&node.id.startsWith('map3_');
   const selectedLevels=map3Trial?map3Levels:experimentLevels;
   if(selectedLevels)for(const enemy of b.enemies){
    const lv=selectedLevels.get(r.dungeonId+'|'+enemy.monsterId);
    assert(Number.isSafeInteger(lv),r.dungeonId+'|'+enemy.monsterId);
    enemy.lv=lv;
   }
   if(r.dungeonId===goalIds[2]&&r.floor===3)for(const enemy of b.enemies)if(enemy.monsterId==='map2_gate_bulk'){
    if(opts.bulkBasicSingle) enemy.skillProfile.skills=enemy.skillProfile.skills.map(skill=>skill.basic?{...skill,targets:1}:skill);
    if(opts.bulkStr15) enemy.str=Math.round(enemy.str*.85);
   }
   if(node.id==='map3_drowned_quarter'&&r.floor===6&&(opts.nerisBasic2||opts.nerisMag85)){
    const enemy=b.enemies.find(e=>e.monsterId==='map3_city_neris');
    assert(enemy);
    if(opts.nerisBasic2)enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic?{...s,targets:2}:s);
    if(opts.nerisMag85)enemy.mag=Math.round(enemy.mag*.85);
   }
   const boss=b.enemies.some(e=>e.monsterId===node.bossId);
   if(opts.ridgeBasicTargets&&node.id==='map4_thundercrest'&&boss){
    const enemy=b.enemies.find(e=>e.monsterId===node.bossId);
    enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:opts.ridgeBasicTargets}:s);
   }
   if(opts.orionBasicTargets&&node.id==='map4_firmament_altar'&&r.floor===3){
    const orion=b.enemies.find(e=>e.monsterId==='map4_canopy_orion');
    if(orion)orion.skillProfile.skills=orion.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:opts.orionBasicTargets}:s);
   }
   if((opts.caelothBasicTargets||opts.caelothMag)&&node.id==='map4_firmament_altar'&&r.floor===6){
    const caeloth=b.enemies.find(e=>e.monsterId==='map4_canopy_caeloth');
    if(caeloth&&opts.caelothBasicTargets)
     caeloth.skillProfile.skills=caeloth.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:opts.caelothBasicTargets}:s);
    if(caeloth&&opts.caelothMag)caeloth.mag=Math.round(caeloth.mag*opts.caelothMag);
   }
   if(opts.orthezBasicTargets&&node.id==='map5_sector_zero'&&r.floor===5){
    const orthez=b.enemies.find(e=>e.monsterId==='map5_null_orthez');
    if(orthez)orthez.skillProfile.skills=orthez.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:opts.orthezBasicTargets}:s);
   }
   if(preparingZero&&(opts.azravelBasicTargets||opts.azravelSweepFrom||opts.azravelMag)){
    const azravel=b.enemies.find(e=>e.monsterId==='map5_null_azravel');
    if(azravel){
     azravel.skillProfile.skills=azravel.skillProfile.skills.map(s=>{
      if(opts.azravelBasicTargets&&s.basic&&s.kind==='attack')return {...s,targets:opts.azravelBasicTargets};
      if(opts.azravelSweepFrom&&s.id==='map5_null_azravel_sweep')return {...s,when:{...s.when,fromRound:opts.azravelSweepFrom}};
      return s;
     });
     if(opts.azravelMag)azravel.mag=Math.round(azravel.mag*opts.azravelMag);
    }
   }
   const gram=node.id===goalIds[0]&&boss;
   if(traceEntry){
    const map=node.id.match(/^map[1-5](?=_)/)?.[0];
    a.firstByStar[star]??=entrySnapshot(b,node);
    if(map)a.firstByMap[map]??=entrySnapshot(b,node);
    if(boss&&goalIds.includes(node.id))a.firstReferenceBoss[node.id]??=entrySnapshot(b,node);
   }
   if(boss){
    if(!times[node.id])a.firstBossStats??={};
    if(!times[node.id])a.firstBossStats[node.id]=saved();
    times[node.id]??=a.battles+1;
   }
   if(!a.firstStar2&&star>=2)a.firstStar2={battles:a.battles+1,trips:a.trips};
   if(((traceBossState&&node.id==='map3_drowned_quarter'&&[3,6].includes(r.floor))||
     (snapshotSitesArg.includes(node.id)&&b.enemies.some(e=>e.boss&&!e.bounty)))&&(repeatSnapshots||!a.bossStates.some(x=>x.site===node.id&&x.floor===r.floor))){
    a.bossStates.push({site:node.id,floor:r.floor,trip:a.trips,battleNumber:a.battles+1,game:structuredClone(s.game),battle:structuredClone(b)});
   }
   const vitals=()=>s.game.party.map((m,i)=>({
    hp:m.hp, mp:m.mp, maxHp:maxHp(data,m), maxMp:maxMp(data,m), status:Object.keys(b.allies[i].statuses)
   }));
   const studyFight=traceEntry&&tracedSites.has(node.id)?{
    battle:a.battles+1, trip:a.trips, site:node.id, floor:r.floor, season:r.worldSeason,
    foes:b.enemies.map(e=>({id:e.monsterId,level:e.lv,maxHp:e.maxHp??e.hp})),
    before:vitals(), itemsBefore:structuredClone(s.game.items), queued:{},
   }:null;
   const supportTrace=traceFinalSupport&&studyFight&&preparingZero?{uses:{},applied:{},enemyActions:{},active:{}}:null;
   const azravelIndex=supportTrace?b.enemies.findIndex(e=>e.monsterId==='map5_null_azravel'):-1;
   const azravel=azravelIndex>=0?b.enemies[azravelIndex]:null;
   const onEnemyAction=azravel?(i,name)=>{
    if(i!==azravelIndex)return;
    add(supportTrace.enemyActions,name,1);
    for(const id of ['burn','bleed'])if(azravel.statuses[id])add(supportTrace.active,id,1);
   }:null;
   const actualBoss=publicAudit&&b.enemies.find(e=>e.boss&&!e.bounty);
   const bossArrival=actualBoss?{id:actualBoss.monsterId,site:node.id,floor:r.floor,battle:a.battles+1,trip:a.trips,party:vitals(),levels:s.game.party.map(m=>m.lv),gold:s.game.gold,ap:s.game.party.map(m=>m.ap),
    ...(opts.profile?{...growthState(),star,questionsBefore:a.asked,loadout:entrySnapshot(b,node).party,...(step2Xp?{step2Stats:step2Stats()}:{}),}:{}),
   }:null;
   if(gearFlow&&bossArrival)gearFlow.boss(s.game,{star,battle:a.battles+1,trip:a.trips,site:node.id,floor:r.floor,
    questionsBefore:a.asked,id:actualBoss.monsterId},bossArrival.party);
   if(equipmentAudit&&bossArrival&&!a.equipmentAudit.firstBossGear[bossArrival.id])
    a.equipmentAudit.firstBossGear[bossArrival.id]=s.game.party.map(m=>({job:m.job,gear:Object.values(m.equip).filter(Boolean).map(equipmentRow)}));
   const counterTrace=lateCounterAudit&&['map5_seal_gramus','map5_null_orthez'].includes(actualBoss?.monsterId)
      ? {actions:{},observedTurns:0,stockedTurns:0,used:0} : null;
   const observedEnemyAction=counterTrace?(i,name)=>{
    if(b.enemies[i]===actualBoss||b.enemies[i]?.monsterId===actualBoss.monsterId)add(counterTrace.actions,name,1);
   }:onEnemyAction;
   const pairedEntry=args.includes('--equipment-entry-snapshots')?{
    ordinal:a.battles+1,site:node.id,floor:r.floor,star,foes:b.enemies.map(e=>[e.monsterId,e.lv]),
    game:structuredClone(s.game),battle:structuredClone(b),commands:{}}:null;
   let asked=0,ticks=0;
   while(!b.result&&asked<300&&ticks++<1500){
    if(!nextTurn(data,s.game,b,observedEnemyAction?{onEnemyAction:observedEnemyAction}:undefined))break;
    if(!prepareQuizAction(data,s.game,b))continue;
    const options=actionOptions(data,s.game,b,b.turn.i);
    let action=opts.profile?growthAction(data,s.game,b,options,opts.profile,a.policy):chooseAction(data,s.game,b,options,{supportAware:Boolean(preparingZero)});
    if(counterTrace){
     const seal=actualBoss.monsterId==='map5_seal_gramus';
     const status=seal?'seal':'bleed',itemId=seal?'throat_drop':'blood_salve';
     const exposed=s.game.party.map((m,j)=>({j,hp:m.hp/maxHp(data,m)}))
        .filter(({j,hp})=>b.allies[j].statuses[status]&&hp>.15)
        .sort((a,b)=>a.hp-b.hp);
     const stocked=options.items.some(row=>row.item.id===itemId&&!row.reason);
     if(stocked)counterTrace.stockedTurns++;
     if(exposed.length)counterTrace.observedTurns++;
     const revival=action.type==='item'&&data.items.get(action.itemId)?.effect==='revive_pct'
       ||action.type==='skill'&&data.skills.get(action.skillId)?.kind==='revive';
     if(exposed.length&&stocked&&!revival){
      action={type:'item',itemId,target:exposed[0].j};
      counterTrace.used++;
     }
    }
    if(opts.altarCounter&&node.id==='map4_firmament_altar'&&r.floor===3){
     const j=b.enemies.findIndex(e=>e.monsterId==='map4_canopy_orion'&&e.hp>0);
     action=orionTacticalAction(b,options,j,{guard:opts.altarShield})??action;
    }
    if(preparingZero&&opts.azravelAffinity&&action.type!=='item'){
     const m=s.game.party[b.turn.i], picked=data.skills.get(action.skillId);
     const ids={warrior:['warrior_A05','bleed'],black_mage:['black_mage_A04','burn']}[m.job];
     const target=b.enemies.findIndex(e=>e.monsterId==='map5_null_azravel'&&e.hp>0);
     if(ids&&target>=0&&(!picked||picked.kind==='attack')&&!b.enemies[target].statuses[ids[1]]
      &&options.skills.some(x=>x.skill.id===ids[0]&&!x.reason))action={type:'skill',skillId:ids[0],target};
    }
    if(pairedEntry)add(pairedEntry.commands,(action.skillId??action.itemId??action.type),1);
    if(studyFight)add(studyFight.queued,action.skillId??action.itemId??action.type,1);
    let wordId='synthetic-answer', reason='practice', question;
    if(publicAudit){
     const next=picker.next(learningNow)??{word:lex.words[0],reason:'practice'};
     wordId=next.word.id;reason=next.reason;
     question={...makePracticeQuestion(next.word,lex,{direction:DIRECTION.EN_JA,format:'meaning',familiar:scheduler.isFamiliar(studyStore.get(wordId)),rng:wordRng}),wordId,reason};
     s.run.quiz=picker.toState();
    }
    setPending(b,action,question??{wordId});
    if(publicAudit){
     const charges=b.enemies.flatMap(e=>e.redesignCharge?[{enemy:e.monsterId,...e.redesignCharge}]:[]);
     const profile=charges.length?`charge:${node.id}:${charges.map(e=>e.skill.id).join(',')}`:'pending';
     if(!a.publicAudit.reloads.some(x=>x.profile===profile)){
      assert.ok(s.save(), `saving failed: ${node.id}/${r.floor}/${profile}`);
      const resumed=new GameSession({storage});
      for(const key of ['pending','turn','queue','enemies','allies','round','rng','seed'])
       assert.deepEqual(JSON.parse(JSON.stringify(resumed.run.battle[key]??null)),JSON.parse(JSON.stringify(b[key]??null)), `reload changed ${key}: ${profile}`);
      assert.equal(resumed.run.enemyTacticsRevision,r.enemyTacticsRevision);
      assert.deepEqual(resumed.game.party.map(m=>[m.hp,m.mp,m.ap]),s.game.party.map(m=>[m.hp,m.mp,m.ap]));
      a.publicAudit.reloads.push({profile,site:node.id,floor:r.floor,battle:a.battles+1,trip:a.trips,charges});
      s=resumed;b=s.run.battle;
      picker=new QuestionPicker({lex,store:studyStore,scheduler,stoneId:lesson,nowMs:learningNow,state:s.run.quiz});
     }
    }
    const correct=answer()<opts.rate;
    if(publicAudit){
     const rec=scheduler.review(studyStore.get(wordId),correct,learningNow);
     studyStore.recordAnswer(wordId,rec,scheduler.dayOf(learningNow),correct,{retryGap:scheduler.retryGap});
     picker.report(wordId,correct);
     s.run.quiz=picker.toState();
     const rewards=b.learningRewards??={answers:0,total:0};
     rewards.answers++;rewards.total+=correct?(learningWeights[reason]??1):1;
    }
    const affinity=azravel&&{warrior_A05:'bleed',black_mage_A04:'burn'}[action.skillId];
    const hadAffinity=affinity&&Boolean(azravel.statuses[affinity]);
    resolvePending(data,s.game,b,correct);
    if(affinity){
     add(supportTrace.uses,affinity,1);
     if(!hadAffinity&&azravel.statuses[affinity])add(supportTrace.applied,affinity,1);
    }
    if(traceEntry&&correct)a.correct++;
    asked++;
   }
   if(pairedEntry)(a.equipmentAudit.entryFights??=[]).push({...pairedEntry,asked,outcome:b.result,rounds:b.round,
    exit:s.game.party.map(m=>[m.hp,m.mp])});
   const record=gram?a.gram:!boss?a.ordinary:null;
   if(record){record.count++;record.questions+=asked;record.rounds+=b.round;}
   a.battles++;a.asked+=asked;
   if(equipmentAudit&&args.includes('--progress')&&a.battles%30===0)
    console.error(JSON.stringify({arm:equipmentAudit,seed,battle:a.battles,site:node.id,trips:a.trips,hp:s.game.party.map(m=>m.hp)}));
   add(starFights,star,1);
   const summary=a.byStar[star]??={checkpoints:{},bossAttempts:0,bossWins:0,rounds:[],questions:[],wins:0};
   summary.rounds.push(b.round);summary.questions.push(asked);
   if(boss)summary.bossAttempts++;
   if(!b.result){a.halt='battle timeout';break;}
   if(b.result==='win'){a.wins++;summary.wins++;if(boss)summary.bossWins++;if(gram)a.gram.wins++;}
   const rewardMultiplier=star===2&&(!opts.lateStar2Only||lateStar2.has(node.id))
     ? opts.xpStar2Multiplier??(opts.xpStar2Plus50?1.5:opts.xpPilot?3:1)
     : opts.xpPilot&&star===1?2:1;
   const rewardData=rewardMultiplier===1?data:{...data,publicMonsterFixedRewards:{...data.publicMonsterFixedRewards,
    ...Object.fromEntries(b.enemies.filter(e=>!e.bounty).flatMap(e=>{
     const reward=publicMonsterReward(data,data.monsters.get(e.monsterId));
     return reward?[[e.monsterId,{...reward,exp:Math.round(reward.exp*rewardMultiplier)}]]:[];
    }))}};
   if(node.id===goalIds[2])a.gateBattles.push({floor:r.floor,foes:b.enemies.map(e=>e.monsterId),asked,rounds:b.round,outcome:b.result,
     goldBefore:s.game.gold, partyLevels:s.game.party.map(m=>m.lv),dead:s.game.party.filter(m=>m.hp<=0).length});
   const completedTrace=studyFight?{...studyFight,...(supportTrace?{supportTrace}:{}),outcome:b.result,rounds:b.round,asked,after:vitals(),
    itemsAfter:structuredClone(s.game.items),livingEnemies:b.enemies.filter(e=>e.hp>0).length}:null;
   if(bossArrival)a.publicAudit.bosses.push({...bossArrival,...(opts.profile?{afterBattleParty:vitals()}:{}),questions:asked,rounds:b.round,outcome:b.result,...(counterTrace?{counterTrace}:{})});
   const rewardFloor=r.floor; // afterBattle can advance the run object to the next floor.
   const appliedRewards=xpTrial?xpTrial.xpVariantRewardData(rewardData,{variant:step2Xp,dungeonId:node.id,star,enemies:b.enemies,encounterKind:b.encounterKind,practice:r.training}):rewardData;
   const observedBag=gearFlow?[...r.backpack.gear]:null;
   const res=afterBattle(appliedRewards,s);
   gearFlow?.reward(s.game,observedBag,s.run,res,{battle:a.battles,trip:a.trips,site:node.id,floor:rewardFloor,star});
   if(step2Xp){
    const cell=a.step2.byStar[star]??={ordinary:[],boss:[],other:[]};
    const key=actualBoss?'boss':b.enemies.some(e=>e.bounty)?'other':'ordinary';
    cell[key].push({battle:a.battles,site:node.id,win:b.result==='win',rounds:b.round,asked,xp:res.growth.map(x=>x.xp),
     effectiveEnemyLevels:b.enemies.map(e=>e.lv)});
    if(a.battles%10===0)a.step2.checkpoints.push({battle:a.battles,star,stats:step2Stats()});
   }
   if(opts.profile){
    res.growth.forEach(({ap,xp},i)=>{a.growth.earnedAp[i]+=ap;a.growth.earnedXp[i]+=xp;});
    captureCatalog();
   }
   if(traceNamedLoot)a.namedLoot.drops.push(...namedItems(res.loot?.gear).map(item=>({...item,site:node.id,floor:rewardFloor,battle:a.battles,trip:a.trips})));
   captureRank();
   if(completedTrace)a.lateTrace.push({...completedTrace,growth:res.growth,lootGold:res.loot?.gold??0,
    lootCount:res.loot?.gear?.length??0});
   a.found+=res.loot?.gear?.length??0;
   if(!s.run){
    a.wipes++;if(a.trips===1)a.firstGrass=false;
    assert(s.game.party.every(m=>m.hp===maxHp(data,m)&&m.mp===maxMp(data,m)&&!m.persist?.length),'wipe must fully recover');
    a.firstWipe??={battles:a.battles,questions:a.asked,trips:a.trips};
    lastFail=node.id;
    line.at(-1).result='wipe';line.at(-1).failed=lastFail;
    add(chapterFailures,target+1,1);
    restocks=1+(++targetFails>=3?1:0);
   }
   if(checkpoints.includes(a.battles))a.snapshots[a.battles]=saved();
   if(checkpoints.includes(starFights[star]))summary.checkpoints[starFights[star]]=saved();
  }
  if(a.halt)break;
  if(s.run?.state==='cleared'&&a.battles===limit){
    const r=s.run;
    if(reachedGoal(r,target))
      a.milestones[target+1]={node:r.dungeonId,battle:a.battles,trips:a.trips,first:times[r.dungeonId]??null,beforeTown:saved()};
    if(r.dungeonId==='map1_grassland'&&a.trips===1){a.firstGrass=true;a.firstGear=r.backpack.gear.length;}
    settle();line.at(-1).result='return';
  }
 }
 if(!s.run&&!a.halt)town();
 if(equipmentAudit)a.equipmentAudit.lastWeight=s.game.party.map(m=>equipmentWeight(data,m)?.total??null);
 a.final=saved();
 if(gearFlow)a.gearFlow=gearFlow.finish(s.game,s.run);
 captureRank();
 if(traceProgression){
  const defeats=s.game.catalog?.defeats??{};
  const ids=new Set([...baseOrdinary.values()].flatMap(set=>[...set]));
  a.bestiary={
   currentAward:s.game.guildRecords?.bestiary?.length??0,
   // Shared monster ID across tiers counts once for fame.
   byThreshold:[1,3,5,10,20,30].map(k=>{
    const reached=[...ids].filter(id=>(defeats[id]??0)>=k);
    const bonus=reached.filter(id=>(defeats[id]??0)<30).reduce((sum,id)=>
     sum+guildPointBase(data,data.monsters.get(id).rank)*(data.balance.guild_points?.bestiary_multiplier??5),0);
    return {defeats:k,reached:reached.length,total:ids.size,extraFameAtEndpoint:bonus};
   }),
   byStar:Object.fromEntries([...baseOrdinary].map(([star,ids])=>[star,Object.fromEntries([...ids].sort().map(id=>[id,defeats[id]??0]))])),
  };
 }
 if(checkpoints.includes(a.battles))a.snapshots[a.battles]=a.final;
 if(opts.profile&&a.growth){
  a.growth.initialAp=startingAp;
  a.growth.diaryDraws=s.game.studyJournal?.draws?.length??0;
  assert.equal(a.growth.diaryDraws,0,'growth campaigns must not draw study-journal rewards');
 }
 a.censor=a.halt??(a.battles>=limit?'battle horizon':'trip horizon');
 a.firstBoss=Object.fromEntries(Object.entries(times));
 a.rank=a.final.rank;a.usedHighCensored=prestigious.size;a.kindDiversity=known.size;a.initGold=initGold;
 return a;
}
const quant=(arr,p)=>arr.length?[...arr].sort((a,b)=>a-b)[Math.ceil(arr.length*p)-1]:null;
const agg=arr=>({n:arr.length,mean:arr.length?+((arr.reduce((s,x)=>s+x,0))/arr.length).toFixed(3):null,p10:quant(arr,.1),p50:quant(arr,.5),p90:quant(arr,.9)});
function summary(rows){
 const counts=(key)=>rows.reduce((z,x)=>z+x[key],0);
 const pick=(run,key,field)=>run[key][field];
 const avg=(key,field)=>agg(rows.filter(r=>r[key].count).map(r=>pick(r,key,field)/r[key].count));
 const first=(key)=>agg(rows.flatMap(r=>r[key]? [r[key].battles]:[]));
 return {
  firstGrass:{attempts:rows.filter(r=>r.firstGrass!==null).length,successful:rows.filter(r=>r.firstGrass).length,gearOnSuccess:agg(rows.filter(r=>r.firstGrass).map(r=>r.firstGear))},
  milestones:Object.fromEntries(routeGoals.map((node,i)=>[i+1,{node,cleared:rows.filter(r=>r.milestones[i+1]).length,
    firstBattle:agg(rows.flatMap(r=>r.milestones[i+1]?[r.milestones[i+1].battle]:[]))}])),
  censor:rows.map(r=>r.censor),retreats:counts('retreats'),
  played:agg(rows.map(r=>r.battles)),trips:agg(rows.map(r=>r.trips)),wipes:counts('wipes'),carried:counts('carries'),found:counts('found'),eligible:counts('eligible'),used:counts('equipped'),
  firstSix:first('firstSix'),firstSixTrips:agg(rows.flatMap(r=>r.firstSix?[r.firstSix.trips]:[])),firstUnlock:agg(rows.flatMap(r=>r.firstUnlock==null?[]:[r.firstUnlock])),
  changedUse:agg(rows.map(r=>r.changedUse)), firstStar2:first('firstStar2'),
  gram:{wins:rows.reduce((z,r)=>z+r.gram.wins,0),attempts:rows.reduce((z,r)=>z+r.gram.count,0),questions:avg('gram','questions'),rounds:avg('gram','rounds')},
  ordinary:{questions:avg('ordinary','questions'),rounds:avg('ordinary','rounds')},
  gold:agg(rows.map(r=>r.final.gold)),stock:Object.fromEntries(Object.keys(categories).map(k=>[k,agg(rows.map(r=>r.final.stock[k]))])),
  highUsageSpan:agg(rows.flatMap(r=>r.originSpan)),highSpanCensored:counts('usedHighCensored'),
  rank:rows.reduce((m,r)=>(add(m,r.rank,1),m),{}),halts:rows.filter(x=>x.halt).map(x=>x.halt)
 };
}
const results={limit,perCase,seedStart,...(step25Reference?{step25Reference:true}:{}),...(step2Xp?{step2Xp,step2GearFlow:process.argv.find(x=>x.startsWith('--step2-gear-flow='))?.split('=')[1]??'observe'}:{}),...(process.env.EQ_CAMPAIGN_COMMIT?{commit:process.env.EQ_CAMPAIGN_COMMIT}:{}),rules,levelPilot,star2StatsPilot,publicAudit,branchAudit,equipmentAudit,goalIds:routeGoals,results:{}};
for(const name of selected){
 const rows=[];
 for(let i=0;i<perCase;i++){
  const seedIndex=i+seedStart, campaignSeed=Math.imul(seedIndex,0x9e3779b1)>>>0, r=campaign(cases[name],campaignSeed);
  if(cases[name].profile){r.seedIndex=seedIndex;r.campaignSeed=campaignSeed;}
  rows.push(r);
  if(process.argv.includes('--progress'))console.error(JSON.stringify({name,seedIndex,battles:r.battles,thirdMilestone:r.milestones[3]?.battle??null,endLv:r.final.level,firstBulkLv:r.gateBattles.find(b=>b.foes.includes('map2_gate_bulk'))?.partyLevels?.[0]??null}));
 }
 results.results[name]={...cases[name],summary:summary(rows),runs:rows};
}
console.log(JSON.stringify(results,null,2));
