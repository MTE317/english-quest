// Phase C/F: matched public native-engine battles. Synthetic legal loadouts,
// not natural progression, not player saves. No gameplay values edited.
import assert from 'node:assert/strict';
import {appendFileSync,readFileSync,existsSync} from 'node:fs';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {substitutes,substitute} from '../integration/jobs.mjs';
import {worldDataForRun} from '../../js/world-journey.js';
import {pinEnemyStatsForSite} from '../../js/encounter-stat-preview.js';
import {applyFormationChanges} from '../../js/enemy-profile-v1.js';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp,maxMp,computeStats,gearDef,equipRecommended,equipmentRequiredLevel,canEquip} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,capacity,usedCapacity} from '../../js/growth.js';
import {mintFixedEquipmentBatch,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {makeEncounter,makeWorldBountyOffer,floorRow} from '../../js/encounter.js';
import {createBattle} from '../../js/battle.js';
import {startRun,applyScopedBossBasicAttacks} from '../../js/dungeon.js';
import {applyEnemyBehaviors} from '../../js/enemy-redesign-runtime.js';
import {applyEnemyTacticsForRun} from '../../js/enemy-tactics-rollout.js';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar,validateMagicStoneLoadout} from '../../js/magic-stone-state.js';
import {magicStoneCatalog as catalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {partyModes,partyRoster,partyBuildFor,assignPartyJobs,validatePartyFixture} from './party-comparison.mjs';
import {gearModes,buildGearVariant,validateGearTeam} from './gear-comparison.mjs';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {rngFor} from '../../../sim/balance.mjs';
import {coveredRoster} from '../star13-readiness/encounter-coverage.mjs';
import {CARRY_PROFILES,profileSelection,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {carrySummary,prepareCarrySelection,validateCarrySelection} from '../../js/item-carry.js';
import {itemShopStock,buyItem} from '../../js/town.js';

const d=await loadPublicGameData();
// Capture the release's departure versions once. These are isolated full-HP
// encounters; never use an old expedition or a player's save as the template.
const session=new GameSession({storage:new MemoryStorage()});
session.startNew(createNewGame(d,defaultPartySpecs(d)));
startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
const departure=session.run;
assert.equal(departure.enemyProfileRevision,1);
assert.equal(departure.enemyBehaviorRevision,1);
assert.equal(departure.enemyBossRevision,1);
assert(departure.enemyBossReleaseIds.length && departure.enemyIndividualReleaseIds.length);
function siteData(node) {
 const run={...structuredClone(departure),dungeonId:node.id};
 pinEnemyStatsForSite(d,run,node);
 const data=worldDataForRun(d,run);
 assert.equal(data.enemyProfileRevision,run.enemyProfileRevision);
 return data;
}
assert(d.currentBattleOnly && d.fixedEquipmentPublicRelease && d.fixedEquipmentCatalog);
const stars=process.argv.slice(2).map(Number);
assert(stars.length&&stars.every(s=>Number.isInteger(s)&&s>=1&&s<=12));
const draws=+(process.env.DRAWS??4), mode=process.env.MODE??'matched', out=process.env.OUT;
assert(Number.isInteger(draws)&&draws>0 && (out||process.env.FIXTURES_ONLY==='1'));
assert(['matched','roles','pressure','jobs','gear','parties'].includes(mode));
const quality=process.env.QUALITY===undefined?null:Number(process.env.QUALITY);
assert(quality===null||Number.isInteger(quality)&&quality>=0&&quality<=3);
assert(quality===null||!['gear','pressure'].includes(mode),'QUALITY is incompatible with built-in gear/pressure arms');
const stoneOverride=process.env.STONES??'default';
assert(['default','none','standard'].includes(stoneOverride));
assert(stoneOverride==='default'||!['roles','gear'].includes(mode),'STONE override conflicts with paired arms');
const levelOffset=process.env.LEVEL_OFFSET===undefined?null:Number(process.env.LEVEL_OFFSET);
assert(levelOffset===null||mode==='matched'&&Number.isInteger(levelOffset)&&levelOffset>=-9&&levelOffset<=0,'invalid fixture level offset');
if(process.env.MEMO==='1')assert(globalThis.__championObservationHook,'memo hook must be loaded');
const salt=process.env.SEED_SALT??null; // preserve historical default seeds
const caseSeed=(...parts)=>seedFor('phaseBF',...(salt===null?[]:[salt]),...parts);
const carryProfile=process.env.CARRY_PROFILE??null;
const coverageRequested=()=>Boolean(process.env.ENCOUNTER_COVERAGE);
if(carryProfile)assert(Object.hasOwn(CARRY_PROFILES,carryProfile)&&!process.env.SUPPLIES_JSON,'invalid/conflicting carry profile');
const supplySpec=process.env.SUPPLIES_JSON?JSON.parse(process.env.SUPPLIES_JSON):null;
if(supplySpec!==null){
 assert(typeof supplySpec==='object'&&!Array.isArray(supplySpec));
 assert(Object.values(supplySpec).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10),'supply quantities must be 0..10');
}
function setSupplies(g,star){
 const spec=carryProfile?profileSelection(d,g,star,carryProfile):supplySpec;
 if(spec===null){g.items=prepareCarrySelection(d,g.items,null).selection;return;}
 validateCarrySelection(d,spec,spec);
 // Explicitly synthetic fixed-kit purchase, not natural earned inventory.
 // Reset only fixture stocks, debit the real shop price, report full kit.
 const priceList=itemShopStock(d,g);
 g.items={};
 g.gold=100000000;
 for(const [id,n] of Object.entries(spec)){
  assert(priceList.some(row=>row.item.id===id),'not currently sold: '+id);
  if(n)assert.equal(buyItem(d,g,id,n),n);
 }
 g.fixtureSupplyCost=100000000-g.gold;
}
const jobIds=mode==='jobs'?substitutes(d,defaultPartySpecs(d)):[];
if(process.env.PROBE_JOB)assert(jobIds.includes(process.env.PROBE_JOB));
const customParty=process.env.PARTY_JOBS?.split(',').map(s=>s.trim())??null;
if(customParty)assert(mode==='parties','PARTY_JOBS requires MODE=parties');
const partyArms=mode==='parties'?(customParty?['balanced','custom']:partyModes):[];
const partyRosters=new Map(partyArms.map(m=>[m,partyRoster(d,defaultPartySpecs(d),m,customParty)]));
const modes=mode==='parties'?partyArms:mode==='gear'?gearModes:mode==='jobs'?['balanced',...(process.env.PROBE_JOB?[process.env.PROBE_JOB]:jobIds)]:mode==='matched'?['balanced']:mode==='pressure'?['pressure']:['none','physical','magic','defense','healing','status'];
const accuracies=(process.env.ACCURACIES??'1,.9,.8').split(',').map(Number);
assert(accuracies.every(a=>Number.isFinite(a)&&a>0&&a<=1));
const pref={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m,rolePref=null){
 const p=rolePref??pref[m.job]??['attack','heal','passive'];
 const priority=s=>s.isFinal?100:(p.includes(s.kind)?p.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);
 const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let i=0;i<500;i++){
  const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}
  const upgrade=skills.find(s=>!upgradeSkillBlock(d,m,s));if(upgrade){upgradeSkill(d,m,upgrade.id);continue;}break;
 }
 const max=capacity(d,m),used=usedCapacity(d,m);assert(used.actions<=max.actions&&used.passives<=max.passives);
}
function prepare(star,jobId=null,control=null,roster=null){
  const g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
  const slot=jobId?substitute(d,g,jobId):null;
  if(roster)assignPartyJobs(d,g,roster);
  if(control)g.nextUid=control.nextUid;
  g.worldJourney.stones=d.worldRoutes.stones.filter(s=>s.entries?.every(k=>(d.worldRoutes.nodes.find(n=>n.key===k)?.rank??1)<=star)).map(s=>s.id);
  g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>n.rank<=star&&!n.pending).map(n=>n.key);
  assert.equal(magicStoneProgressStar(d,g),star);
  const gearStar=mode==='pressure'?Math.max(1,star-1):star;
  const models=d.fixedEquipmentCatalog.atStar(gearStar);
  // Midband same-star gear and nonzero AP, not stage S0 or natural-earned.
  for(const [index,m] of g.party.entries()){
    if(control&&index!==slot){g.party[index]=structuredClone(control.party[index]);continue;}
    m.lv=levelOffset!==null?star*10+levelOffset:mode==='pressure'?star*10-9:star*10-5;m.ap=star*(mode==='pressure'?40:250);train(m,roster?partyBuildFor(m.job)?.pref??null:null);
    // A controlled all-at-star arm must not include free starter gear in its
    // recommendation candidate set. Current recommendations legitimately keep
    // unique/special low-star items in ordinary unrestricted play.
    if(mode==='gear'||mode==='parties'||quality!==null){m.equip={};m.equipmentLocks={};}
    // Reset recommendation candidates per member: independently allocated real items, distinct minted UIDs.
    g.storage.gear=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,
      models.flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality:quality??(mode==='pressure'?0:1)}))));
    equipRecommended(d,g,m,{targetStar:gearStar});assert(m.equip.weapon);
    for(const [slot,x] of Object.entries(m.equip))if(x){assert(isFixedEquipmentGear(x));const def=gearDef(d,x);assert(m.lv>=equipmentRequiredLevel(def,d));assert(canEquip(d,m,slot,x).ok,`${star}:${m.job}:${slot}`);}
    assert(equipmentWeight(d,m)?.ok);m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  }
  const uids=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(e=>e.uid));assert.equal(new Set(uids).size,uids.length);
  g.storage.gear=[];
  // Keep the game's finite initial consumables; no additional free consumables.
  return g;
}
// Same roster, AP, skills, quality and gear across role variants. Slots are
// filled in priority order, up to the current member's capacity.
// The mode alters only magic stones. Non-role slots use neutral fixed choices.
function stoneIds(mode,star,i){
 const common=['proc_poison','proc_burn','proc_bleed','proc_bind','proc_blind','proc_burn'];
 const balanced=[['atk_weapon_skill','atk_normal'],['proc_taunt','support_shield'],['proc_bleed','status_rate'],['support_heal','support_mp'],['support_buff','support_heal'],['atk_magic','support_mp']];
 const physical=[['atk_weapon_skill','atk_normal'],['atk_weapon_skill','atk_normal'],['atk_weapon_skill','atk_normal'],...balanced.slice(3)];
 const magic=[...balanced.slice(0,3),['atk_magic','support_mp'],['atk_magic','support_mp'],['atk_magic','elem_fire']];
 const defense=[['support_shield','support_buff'],['proc_taunt','support_shield'],['support_buff','support_mp'],['support_shield','support_heal'],['support_shield','support_buff'],['support_shield','support_mp']];
 const healing=[['support_heal','support_mp'],['support_heal','support_shield'],['support_heal','support_mp'],['support_heal','support_mp'],['support_heal','support_buff'],['support_heal','support_mp']];
 const status=[[common[0],'status_rate'],['proc_taunt','status_rate'],[star>=3?'proc_paralysis':common[2],'status_rate'],[star>=2?'proc_sleep':common[3],'status_rate'],[star>=3?'proc_seal':common[4],'status_rate'],[star>=4?'proc_curse':common[5],'status_rate']];
 if(mode==='none')return [];
 return {balanced,pressure:balanced,physical,magic,defense,healing,status}[mode][i].map(id=>{assert(catalog.effect(id),id);return id;});
}
function kit(g,star,mode,party=false){
 if(stoneOverride==='none'){g.magicStoneV1=emptyMagicStoneState();return g;}
 if(stoneOverride==='standard')mode='balanced';
 const rank=star<5?'low':star<9?'mid':'high', stones=emptyMagicStoneState();
 g.party.forEach((m,i)=>{
  const group=catalog.weaponGroup(gearDef(d,m.equip.weapon).kind);
  let remaining=magicStoneCapacity(m.lv);
  (party?(partyBuildFor(m.job)?.stones??['support_mp','support_buff']):stoneIds(mode,star,i)).forEach((effect,index)=>{
   const def=catalog.effect(effect), itemId=['gem',def.group_specific?group:'all',effect,mode==='pressure'?'low':index===0?rank:'low'].join('_');
   const item=catalog.item(itemId);
   assert(item,itemId);
   if(item.cost>remaining)return;
   remaining-=item.cost;
   stones.instances.push({uid:'ms:'+stones.nextUid++,itemId,ownerMemberId:m.id,slotIndex:index});
  });
  validateMagicStoneLoadout(stones.instances.filter(x=>x.ownerMemberId===m.id),{level:m.lv,group});
 });
 g.magicStoneV1=stones;
 return g;
}
function snapshot(team){return team.party.map(m=>({job:m.job,lv:m.lv,apRemaining:m.ap,stats:computeStats(d,m),gear:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([s,g])=>[s,{id:g.id,quality:g.quality,star:gearDef(d,g).star}])),weight:equipmentWeight(d,m),loadout:m.loadout,learned:m.learned,skillLevels:m.skillLevels??{},stones:team.magicStoneV1.instances.filter(x=>x.ownerMemberId===m.id).map(x=>x.itemId)}));}
const roles=['normal','strong','midboss','boss','bounty'];
function roleOf(foes){return roles[Math.max(...foes.map(e=>roles.indexOf(currentEncounterRole(d,e))))];}
function roster(star){
 const result=[];
 const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.id.localeCompare(b.id));
 for(const n of nodes){
  const data=siteData(n);
  const rows=structuredClone(d.dungeonFloors.filter(x=>x.dungeonId===n.id)).sort((a,b)=>a.floor-b.floor);
  rows.forEach(applyFormationChanges);
  const ordinary=rows.filter(x=>x.worldEncounter?.formation&&!x.worldFixedEncounter);
  const fixed=rows.filter(x=>x.worldFixedEncounter);
  // One authored normal formation draw per node and seed; category of actual draw is retained.
  for(let i=0;i<draws;i++){
   if(ordinary.length){
    const row=ordinary[i%ordinary.length];
    const seed=caseSeed(n.id,row.floor,i,'field');
    const enemies=makeEncounter(data,n.id,row.floor,rngFor(seed),{rowOverride:row});result.push({n,row,seed,trial:i,enemies,role:roleOf(enemies)});
   }
   for(const row of fixed){
    const seed=caseSeed(n.id,row.floor,i,'fixed');
    const enemies=makeEncounter(data,n.id,row.floor,rngFor(seed),{rowOverride:row});result.push({n,row,seed,trial:i,enemies,role:roleOf(enemies)});
   }
   for(const option of n.bounties??[]){
    const row=floorRow(d,n.id,option.floors[i%option.floors.length]);
    const seed=caseSeed(n.id,row.floor,i,'bounty',option.id);
    const enemies=makeWorldBountyOffer(data,n.id,row,option,'all',rngFor(seed)).enemies;
    result.push({n,row,seed,trial:i,enemies,role:roleOf(enemies)});
   }
  }
 }
 return result;
}
function selectedForRoles(rows){
 // Deterministic stratified subset of up to 2 distinct sites per class and trial.
 const pick=[];
 for(const role of process.env.ROLE_SCOPE==='primary'?['normal','boss','bounty']:roles){
  const candidates=rows.filter(r=>r.role===role), sites=[...new Set(candidates.map(r=>r.n.id))];
  const maxSites=+(process.env.ROLE_SITES??2);assert([1,2].includes(maxSites));
  const selectedSites=maxSites===1?sites.slice(0,1):sites.length<=2?sites:[sites[0],sites.at(-1)];
  for(const trial of new Set(candidates.map(r=>r.trial))){
   for(const site of selectedSites){const row=candidates.find(r=>r.trial===trial&&r.n.id===site);if(row)pick.push(row);}
  }
 }
 return pick;
}
const fixtures=process.env.FIXTURE_INPUT?new Map(readFileSync(process.env.FIXTURE_INPUT,'utf8').trim().split('\n').map(line=>{const x=JSON.parse(line);return [`${x.star}/${x.mode}`,x.game];})):null;
const resumeKey=(r)=>[r.star,r.mode,r.accuracy,r.site,r.floor,r.seed].join('/');
// A fixed-case recheck isolates affected rows after a reproducible bug fix.
// Keep it separate from the full-run aggregate; never treat a targeted subset
// as a natural prevalence or win-rate estimate.
const onlyCases=process.env.ONLY_CASES?new Set(readFileSync(process.env.ONLY_CASES,'utf8').trim().split('\n').filter(Boolean).map(l=>resumeKey(JSON.parse(l)))):null;
const seenOnly=new Set();
const shard=process.env.SHARD?.split('/').map(Number)??null;
if(shard)assert(coverageRequested()&&!onlyCases&&shard.length===2&&shard.every(Number.isSafeInteger)&&shard[0]>=0&&shard[0]<shard[1]&&shard[1]>1,'invalid coverage shard');
const completed=process.env.RESUME==='1'&&existsSync(out)?new Map(readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(line=>{
 const row=JSON.parse(line);
 assert.equal(row.enemyProfileRevision,departure.enemyProfileRevision);
 assert.equal(row.enemyBehaviorRevision,departure.enemyBehaviorRevision);
 assert.equal(row.enemyBossRevision,departure.enemyBossRevision,'旧版の単戦結果には追記できません');
 assert.deepEqual(row.enemyBossReleaseIds,departure.enemyBossReleaseIds);
 assert.deepEqual(row.enemyIndividualReleaseIds,departure.enemyIndividualReleaseIds);
 assert(row.carry&&row.fixtureOptions?.carryProfile===carryProfile,'old/different carry contract; use fresh output');
 assert.deepEqual(row.fixtureOptions.supplies,supplySpec,'different explicit supplies');
 if(process.env.ENCOUNTER_COVERAGE){assert.equal(row.coverage,process.env.ENCOUNTER_COVERAGE);assert.equal(row.fixtureOptions.quality,quality);assert.equal(row.fixtureOptions.stones,stoneOverride);assert.equal(row.fixtureOptions.salt,salt);assert.equal(row.fixtureOptions.levelOffset??null,levelOffset);}
 assert(Array.isArray(row.bossPlacements)&&Array.isArray(row.individualPlacements));
 return [resumeKey(row),row];
})):new Map();
for(const star of stars){
 const missing=modes.some(m=>!fixtures?.has(`${star}/${m}`));
 const base=missing&&(!fixtures||process.env.FIXTURE_ALLOW_MISSING==='1')?prepare(star):null;
 const gearBase=mode==='gear'?(fixtures?.get(`${star}/standard`)??(base?kit(structuredClone(base),star,'balanced'):null)):null;
 const teams=new Map(modes.map(m=>{
   const frozen=fixtures?.get(`${star}/${m}`);
   const team=frozen?structuredClone(frozen):mode==='gear'?(gearBase?buildGearVariant(d,gearBase,star,m):null):!base?null:
     mode==='parties'&&m!=='balanced'?kit(prepare(star,null,null,partyRosters.get(m)),star,'balanced',true):
     mode==='jobs'&&m!=='balanced'?kit(prepare(star,m,base),star,'balanced'):
     kit(structuredClone(base),star,m);
   assert(team,`missing frozen fixture ${star}/${m}`);
   if(coverageRequested()&&frozen){for(const member of team.party){
     assert.equal(member.lv,star*10+(levelOffset??-5),'different fixture level');
     for(const [slot,item] of Object.entries(member.equip))if(item){assert(isFixedEquipmentGear(item));if(quality!==null)assert.equal(item.quality,quality,'different fixture quality');assert(canEquip(d,member,slot,item).ok);}
   }}
   setSupplies(team,star);
   for(const p of team.party){p.hp=maxHp(d,p);p.mp=maxMp(d,p);assert(equipmentWeight(d,p).ok);}
   return [m,team];
 }));
 const comparisons=mode==='gear'?new Map([...teams].map(([m,g])=>[m,validateGearTeam(d,g,star,m,teams.get('standard'))])):null;
 const partyComparisons=mode==='parties'?new Map([...teams].map(([m,g])=>[m,validatePartyFixture(d,g,star,partyRosters.get(m),quality??1)])):null;
 const coverage=process.env.ENCOUNTER_COVERAGE;
 if(coverage)assert(mode==='matched'&&star<=3&&process.env.REPRESENTATIVE!=='1','coverage requires matched ★1–3');
 const planned=coverage?coveredRoster(d,star,{siteData,caseSeed,draws,scope:coverage}):null;
 if(planned)console.log(JSON.stringify({coverage:planned.summary}));
 const authored=planned?.cases??roster(star), unsharded=mode==='matched'&&process.env.REPRESENTATIVE!=='1'?authored:selectedForRoles(authored);
 const cases=shard?unsharded.filter((_,i)=>i%shard[1]===shard[0]):unsharded;
 if(process.env.COVERAGE_ONLY==='1')continue;
 for(const [m,g] of teams){if(process.env.KITS)appendFileSync(process.env.KITS,JSON.stringify({star,mode:m,fixture:snapshot(g),...(comparisons?{gearComparison:comparisons.get(m)}:{}),...(partyComparisons?{partyComparison:partyComparisons.get(m)}:{})})+'\n');if(process.env.FIXTURE_OUTPUT)appendFileSync(process.env.FIXTURE_OUTPUT,JSON.stringify({star,mode:m,game:g})+'\n');}
 if(process.env.FIXTURES_ONLY==='1')continue;
 let done=0;
 for(const cell of cases){
  for(const [m,team] of teams) for(const accuracy of accuracies){
   const k=resumeKey({star,mode:m,accuracy,site:cell.n.id,floor:cell.row.floor,seed:cell.seed});if(onlyCases&&!onlyCases.has(k))continue;if(onlyCases)seenOnly.add(k);if(completed.has(k)){
     if(comparisons)assert.deepEqual(completed.get(k).gearComparison,comparisons.get(m),'異なる装備比較fixtureの結果には追記できません');
     if(partyComparisons)assert.deepEqual(completed.get(k).partyComparison,partyComparisons.get(m),'異なる編成fixtureの結果には追記できません');
     continue;
   }
   const g=structuredClone(team),initial=validateCarrySelection(d,g.items,g.items), enemies=structuredClone(cell.enemies);
   const data=siteData(cell.n);
   const context={...departure,enemyProfileRevision:data.enemyProfileRevision,
     dungeonId:cell.n.id,floor:cell.row.floor};
   applyEnemyTacticsForRun(context,enemies);
   applyEnemyBehaviors(context,enemies,star);
   applyScopedBossBasicAttacks(context,enemies);
   const b=createBattle(data,g,{enemies,healingRulesGeneration:departure.healingRulesGeneration,onHitStackingGeneration:departure.onHitStackingGeneration,seed:cell.seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null,expeditionStoneSnapshot:expeditionMagicStoneSnapshot(g)});
   const ordinaryProfiles=b.enemies.filter(e=>e.skillProfile?.redesignOrdinary).map(e=>e.monsterId);
   const bossPlacements=b.enemies.filter(e=>e.redesignBossPlacement).map(e=>({monsterId:e.monsterId,id:e.redesignBossPlacement}));
   const individualPlacements=b.enemies.filter(e=>e.redesignIndividual).map(e=>({monsterId:e.monsterId,id:e.redesignIndividual}));
   assert(bossPlacements.every(e=>context.enemyBossReleaseIds.includes(e.id)));
   assert(individualPlacements.every(e=>context.enemyIndividualReleaseIds.includes(e.id)));
   if(m!=='none'&&stoneOverride!=='none')assert.equal(b.magicStoneLoadouts?.length,6);
   let incoming=0, outgoing=0, incomingEnemy=0, actionCounts={},skillUseCounts={},verifiedSkillUseCounts={};
   const slotTelemetry=g.party.map((member,slot)=>({slot,job:member.job,actionCounts:{},skillUseCounts:{},verifiedSkillUseCounts:{},incoming:0,incomingEnemy:0,outgoing:0}));
   const bump=(counts,key)=>{counts[key]=(counts[key]??0)+1;};
   globalThis.__championMemo=process.env.MEMO==='1';
   let r;try{r=runBattle(data,g,b,cell.seed,accuracy,'standard',{maxQuestions:300,
    onHit:hit=>{
     const amount=hit.damage??0;
     if(hit.target?.side==='ally'){
       incoming+=amount;const target=slotTelemetry[hit.target.i];
       if(target)target.incoming+=amount;
       if(hit.source?.side==='enemy'){incomingEnemy+=amount;if(target)target.incomingEnemy+=amount;}
     }else if(hit.target?.side==='enemy'&&hit.source?.side==='ally'){
       outgoing+=amount;const owner=slotTelemetry[hit.source.i];if(owner)owner.outgoing+=amount;
     }
    },
    onAction:e=>{
     if(e.blocked)return;
     const k=e.type==='skill'?d.skills.get(e.skillId)?.kind??'skill':e.type,slot=slotTelemetry[e.slot];
     bump(actionCounts,k);if(slot)bump(slot.actionCounts,k);
     if(e.type==='skill'&&e.skillId){
       bump(skillUseCounts,e.skillId);if(slot)bump(slot.skillUseCounts,e.skillId);
       if(e.verifiedExecution){bump(verifiedSkillUseCounts,e.skillId);if(slot)bump(slot.verifiedSkillUseCounts,e.skillId);}
     }
    }
   });}finally{globalThis.__championMemo=false;}
   assert(slotTelemetry.reduce((n,s)=>n+s.outgoing,0)<=outgoing);
   assert(slotTelemetry.reduce((n,s)=>n+s.incoming,0)<=incoming);
   assert(slotTelemetry.reduce((n,s)=>n+s.incomingEnemy,0)<=incomingEnemy);
   assert.equal(slotTelemetry.reduce((n,s)=>n+Object.values(s.actionCounts).reduce((a,v)=>a+v,0),0),r.questions-r.blocked);
   const carry=carryAudit(d,{mode:'dungeon',initial,...carrySummary(d,initial)},g.items,r.itemCounts);
   const row={star,carry,fixtureOptions:{carryProfile,quality,stones:stoneOverride,salt,supplies:supplySpec,...(levelOffset!==null?{levelOffset}:{}),supplyCost:g.fixtureSupplyCost??null},enemyProfileRevision:data.enemyProfileRevision,enemyBehaviorRevision:context.enemyBehaviorRevision,
     enemyBossRevision:context.enemyBossRevision,bossPlacements,individualPlacements,
     enemyBossReleaseIds:context.enemyBossReleaseIds,enemyIndividualReleaseIds:context.enemyIndividualReleaseIds,
     ordinaryProfiles,...(comparisons?{gearComparison:comparisons.get(m)}:{}),...(partyComparisons?{partyComparison:partyComparisons.get(m)}:{}),role:cell.role,mode:m,accuracy,site:cell.n.id,floor:cell.row.floor,seed:cell.seed,trial:cell.trial,formation:cell.enemies[0].formationId??null,...(coverage?{coverage,caseKind:cell.kind,caseIdentity:cell.identity,caseProbability:cell.probability,...(cell.kind==='rare'?{rareResult:b.enemies.filter(e=>e.rare).map(e=>({id:e.monsterId,defeated:e.hp<=0&&!e.fled,fled:!!e.fled}))}:{} )}:{}),enemies:cell.enemies.map(e=>e.monsterId),...r,incoming,incomingEnemy,outgoing,actionCounts,skillUseCounts,verifiedSkillUseCounts,slotTelemetry};
   appendFileSync(out,JSON.stringify(row)+'\n');done++;
  }
 }
 console.log(JSON.stringify({star,mode,cases:cases.length,trials:done,roles:Object.fromEntries((coverage==='rare'?['rare']:roles).map(r=>[r,cases.filter(c=>c.role===r).length]))}));
}

if(onlyCases&&process.env.FIXTURES_ONLY!=='1')assert.deepEqual([...seenOnly].sort(),[...onlyCases].sort(),'selected recheck cases missing');
