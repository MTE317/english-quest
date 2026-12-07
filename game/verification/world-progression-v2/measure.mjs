import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { GAME_FILES, buildGameData } from '../../js/gamedata.js';
import { readCsv, readJson, MemoryStorage } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { buyItem, itemShopStock, stayInn, revive, reviveCost, sellGear } from '../../js/town.js';
import { cureAtTemple } from '../../js/temple.js';
import { canCraft, craft, craftAccess, facilityUpgrade } from '../../js/workshop.js';
import { conversionPreview, convertMaterials } from '../../js/essences.js';
import { drawStudyReward, recordStudy } from '../../js/study-journal.js';
import { applyTrainingAnswer } from '../../js/training.js';
import { awardCompositionSet, availableStoneStages } from '../../js/workshop-materials.js';
import { equipSkill, learnSkill, upgradeSkill, learnBlock, equipBlock, upgradeSkillBlock, jobChangeFee, changeJob } from '../../js/growth.js';
import { maxHp, maxMp, computeStats, canEquip, gearDef, makeGear, equipFromStorage } from '../../js/character.js';
import { installCombatRulebook } from '../../js/combat-rulebook.js';
import { worldNode, worldEntries, exitChoices, currentSeasonId } from '../../js/world-journey.js';
import { afterBattle, startRun, startNextBattle, chooseWorldBounty, surveyWorldExit, chooseWorldExit, returnToTown, flushPendingLoot, useItemOutsideBattle } from '../../js/dungeon.js';
import { actionOptions, nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { availableBossBuff, chooseTrainingStone, convertForBuilding, spendOnBuild } from './spend-policy.mjs';

const env=process.env;
const maxMap=Number(env.EQ_MAPS??5), layout='map'+maxMap;
const ruleset=env.EQ_RULESET??'public';
assert.ok(['public','legacy','integrated'].includes(ruleset), 'EQ_RULESET: public, legacy or integrated');
assert.ok(env.EQ_ARMOR_PREVIEW == null || ['0','1'].includes(env.EQ_ARMOR_PREVIEW), 'EQ_ARMOR_PREVIEW must be 0 or 1');
const armorOverride=env.EQ_ARMOR_PREVIEW == null ? null : env.EQ_ARMOR_PREVIEW === '1';
const apPolicy=env.EQ_AUDIT_AP??null;
const auditFarmBudget=Number(env.EQ_AUDIT_FARM??0);
assert.ok([null,'reserve','spent'].includes(apPolicy));
assert.ok(Number.isInteger(auditFarmBudget)&&auditFarmBudget>=0&&auditFarmBudget<=20);
if(apPolicy)assert.ok(maxMap===5&&ruleset==='public'&&armorOverride===null,'AP監査用: 公開ルールの全5地域');
const data=apPolicy
 ? buildGameData({...Object.fromEntries(Object.entries(GAME_FILES).map(([k,p])=>[k,p.endsWith('.json')?readJson(p):readCsv(p).rows])),
     worldEnemyRedesign:readJson('world_enemy_redesign.json')})
 : loadData({worldLayout:layout,rules:ruleset==='legacy'?'legacy':'configured',armorPreview:armorOverride});
const graph=data.worldRoutes;
const rankOrder=['E','E+','D','D+','C','C+','B','B+','A','A+','S'];
if(ruleset==='integrated'){
 assert.equal(maxMap,5,'Integrated rules require the complete MAP1–5 data.');
 data.equipmentRules.activeHandsGeneration=1;
 data.equipmentRules.activeAffixGeneration=2;
 installCombatRulebook(data,{...readJson('combat_rules.json'),activeGeneration:1});
}
// Measurement-only override for a matched baseline of the two existing Stone I sources.
const stoneSources=['map1_carabus','map1_aper'];
if(env.EQ_EARLY_STONE_RATE!=null){
 const rate=Number(env.EQ_EARLY_STONE_RATE);
 assert.ok(Number.isFinite(rate)&&rate>=0&&rate<=1);
 for(const id of stoneSources){
  const rule=data.rewardProfiles[id]?.rare;
  assert.equal(rule?.id,'enhancement_stone_1',id);
  rule.chance=rate;
 }
}
const earlyStoneRates=Object.fromEntries(stoneSources.filter(id=>data.rewardProfiles[id]).map(id=>[id,data.rewardProfiles[id].rare.chance]));
const economyPolicy=env.EQ_ECONOMY_POLICY??'baseline';
assert.ok(['baseline','build'].includes(economyPolicy),'EQ_ECONOMY_POLICY: baseline or build');
const building=economyPolicy==='build';
const trainingPolicy=env.EQ_TRAINING_POLICY??'highest';
assert.ok(['highest','needed'].includes(trainingPolicy),'EQ_TRAINING_POLICY: highest or needed');
const extraSectorRuns=Number(env.EQ_SECTOR_REPEATS??0);
const fameFarmKeys=(env.EQ_FAME_FARM??'').split(',').filter(Boolean);
const fameFarmLaps=Number(env.EQ_FAME_FARM_LAPS??4);
const fameFarmUntilS=env.EQ_FAME_FARM_UNTIL_S==='1';
assert.ok(Number.isInteger(fameFarmLaps)&&fameFarmLaps>0&&fameFarmLaps<=200);
for(const key of fameFarmKeys)assert.ok(worldNode(data,key),key);
const sectorPriority=env.EQ_SECTOR_PRIORITY??'equipment';
assert.ok(['equipment','alchemy'].includes(sectorPriority)&&(sectorPriority==='equipment'||extraSectorRuns>0));
assert.ok(Number.isInteger(extraSectorRuns)&&extraSectorRuns>=0&&extraSectorRuns<=5&&(extraSectorRuns===0||maxMap===5));
const partyPreset=env.EQ_PARTY??'default';
const partyJobs={
 martial:['warrior','knight','monk','thief','hunter','white_mage'],
 arcane:['knight','white_mage','black_mage','black_mage','bard','hunter'],
};
assert.ok(partyPreset==='default'||Object.hasOwn(partyJobs,partyPreset),'EQ_PARTY: default, martial, arcane');

const nodes=graph.nodes.filter(n=>!n.pending);
for(let i=1;i<=maxMap;i++) assert.equal(nodes.filter(n=>(n.region??1)===i).length,9,`MAP${i} is not complete`);
const mode=env.EQ_MODE??'legal';
assert.ok(['legal','standard','both'].includes(mode));
const groups=nodes.filter(n=>!env.EQ_NODE || env.EQ_NODE.split(',').includes(n.key));
const seasons=data.seasons.filter(s=>!env.EQ_SEASONS || env.EQ_SEASONS.split(',').includes(s.id));
const accuracies=(env.EQ_ACCURACIES??'.65,.8,.95').split(',').map(Number);
const samples=Number(env.EQ_SAMPLES??2), tries=Number(env.EQ_RETRIES??2);
// Training was replaced by the study journal in #308. Old runs can still
// explicitly select the legacy training scenario for reproduction.
const trainingCount=Number(env.EQ_TRAINING_COUNT??0);
const journalEvery=Number(env.EQ_JOURNAL_EVERY??0);
assert.ok(Number.isInteger(journalEvery)&&journalEvery>=0&&!(journalEvery&&trainingCount));
const journalConfig=journalEvery?readJson('study_rewards.json'):null;
const excludedSkills=new Set((env.EQ_EXCLUDE_SKILLS??'').split(',').filter(Boolean));
for(const id of excludedSkills) assert.ok(data.skills.has(id),id);
const bountyChoice=env.EQ_BOUNTIES==='0'?'skip':'challenge';
const recoveryReserve=env.EQ_RECOVERY_RESERVE??'two';
const salvagePolicy=env.EQ_STONE_SALVAGE??'warehouse';
assert.ok(['warehouse','needed'].includes(salvagePolicy));
assert.ok(['two','party'].includes(recoveryReserve));
const timing={secondsPerBattleQuestion:Number(env.EQ_QUESTION_SECONDS??7),secondsPerBattle:Number(env.EQ_BATTLE_SECONDS??4),
 secondsPerNode:Number(env.EQ_NODE_SECONDS??16),secondsPerTownVisit:Number(env.EQ_TOWN_SECONDS??24),
 secondsPerTrainingPrompt:Number(env.EQ_TRAINING_SECONDS??18)};
assert.ok(Number.isInteger(samples)&&samples>0 && Number.isInteger(tries)&&tries>0 && [0,5,10,15].includes(trainingCount));
assert.ok(seasons.length&&groups.length&&accuracies.every(n=>n>=0&&n<=1)&&Object.values(timing).every(n=>Number.isFinite(n)&&n>0));
const highOptional=new Set(['15','18','27','36','45']);
const priorities=['01','04','08','02','13','14','03','06',
  '10','09','05','07','16','17','12','11','19','23','20','21','22','24','25','26',
  '28','29','32','30','31','33','34','35','37','41','38','39','40','42','43','44','15','18','27','36','45'];
assert.ok(nodes.every(n=>priorities.includes(n.key)));
const policy=env.EQ_ROUTE_PRIORITY??'map2-first';
assert.ok(['map2-first','map3-first'].includes(policy));
const targetOrder=policy==='map3-first'
 ? [...priorities.filter(k=>(worldNode(data,k)?.region ?? 1)===1&&!highOptional.has(k)),...['19','23','20','21','22','24','25','26'],
   ...priorities.filter(k=>(worldNode(data,k)?.region ?? 1)!==1&& !['19','23','20','21','22','24','25','26'].includes(k)), '15']
 : priorities;
const targets=[...new Set(targetOrder)].map(k=>groups.find(n=>n.key===k)).filter(Boolean);
const phrases=readCsv('learning/v1/phrases.csv').rows.filter(r=>r.main_category_id==='00').map(r=>r.phrase_id);
assert.ok(phrases.length);
const stocks={potion:5,ether:3,revive_salts:2,antidote:2};
const equipShields=env.EQ_SHIELDS==='1';
const primary=['weapon','body','head','arm','cloak','accessory1','accessory2',...(equipShields?['offhand']:[])];
const slotOf=s=>s.startsWith('accessory')?'accessory':s==='offhand'?'shield':s;
const mean=array=>array.length?array.reduce((n,x)=>n+x,0)/array.length:null;
const sum=a=>a.reduce((n,x)=>n+x,0);
const add=(ledger,id,qty)=>{ if(qty) ledger[id]=(ledger[id]??0)+qty; };
const expense=(ledger,k,g,fn)=>{const cash=g.gold;const res=fn();add(ledger,k,cash-g.gold);return res;};
function resources(before,after) {
 return Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])]
  .map(id=>[id,(after[id]??0)-(before[id]??0)]).filter(([,n])=>n));
}
function state(g) {
 return {day:g.day,level:g.party.map(m=>m.lv),gold:g.gold,rank:g.rank,fame:g.rankPoints,
  ap:g.party.map(m=>m.ap??0), hp:g.party.map(m=>m.hp),mp:g.party.map(m=>m.mp),
  equipment:g.party.map(m=>Object.fromEntries(Object.entries(m.equip).filter(([,x])=>x).map(([slot,x])=>[slot,
   {id:x.id,star:gearDef(data,x).star,enh:x.enh,source:x.crafted?'craft':'starter or drop'}]))),
  meanHp:sum(g.party.map(m=>m.hp))/sum(g.party.map(m=>maxHp(data,m))),
  meanMp:sum(g.party.map(m=>m.mp))/sum(g.party.map(m=>maxMp(data,m))),
  incapacitated:g.party.filter(m=>m.hp<=0).length, facilities:{...g.facilities}, items:{...g.items},
  materials:{...g.storage.materials}, storedGear:g.storage.gear.length, stones:[...g.worldJourney.stones], visited:[...g.worldJourney.visited]};
}
const initial=(season)=>{
 const specs=defaultPartySpecs(data).map((entry,i)=>partyPreset==='default'?entry:{...entry,job:partyJobs[partyPreset][i]});
 const g=createNewGame(data,specs);
 if(ruleset==='integrated')assert.deepEqual([g.equipmentRulesGeneration,g.affixRulesGeneration,g.combatRulesGeneration,g.individualWeaponRules],[1,2,1,true]);
 g.day+=data.seasons.indexOf(season)*(data.balance.calendar?.days_per_month??30);
 assert.equal(g.party.length,6);
 assert.ok(g.party.every(m=>['weapon','head','body','arm'].every(s=>m.equip[s])), 'Stage 1 starter equipment required');
 return g;
};
const available=(g)=>graph.stones.flatMap(s=>worldEntries(data,g,s.id).map(n=>({stone:s.id,key:n.key})));
const skillsByJob=Object.fromEntries(data.jobs.map(j=>[j.id,[...data.skills.values()].filter(s=>s.job===j.id&&!s.isFinal)]));
function spendAP(m) {
 if(apPolicy==='reserve' && m.learned.length>0) return;
 const skillList=skillsByJob[m.job]??[];
 for(const sk of skillList) {
  if(!learnBlock(data,m,sk)) learnSkill(data,m,sk.id);
  if(!equipBlock(data,m,sk)) equipSkill(data,m,sk.id);
 }
 for(const id of m.loadout?.actions??[]) {
  const sk=data.skills.get(id);
  if(sk) while(!upgradeSkillBlock(data,m,sk)) upgradeSkill(data,m,id);
 }
}
function assignDrop(g,m,slot) {
 const current=m.equip[slot], original=current&&gearDef(data,current);
 const score=e=>{
  const stats=computeStats(data,{...m,equip:{...m.equip,[slot]:e}});
  const magic=['white_mage','black_mage','bard'].includes(m.job);
  return 2*stats.attack+(magic?3:1)*stats.mag+(magic?1:2)*stats.str
    +(magic?.5:.1)*stats.mp+stats.def+stats.res+.12*stats.hp+.8*stats.spd;
 };
 const baseline=score(current??null);
 const best=g.storage.gear.filter(e=>{
  const def=gearDef(data,e);
  return def.slot===slotOf(slot) && (slot!=='weapon'||!original||def.kind===original.kind) && canEquip(data,m,slot,e).ok;
 }).map(e=>({e,rank:score(e)})).sort((a,b)=>b.rank-a.rank || a.e.uid-b.e.uid)[0];
 if(!best || best.rank<=baseline) return null;
 equipFromStorage(data,g,m,slot,best.e.uid);
 return {member:m.job,slot,id:best.e.id,uid:best.e.uid,star:gearDef(data,best.e).star};
}
function prep(g,rng,tracker,{train=false,preferRank7Brew=false}={}) {
 const entry={expenses:{},craft:[],equipped:[],train:null,upgrades:[],block:null};
 const before=state(g), buy=(it,qty)=>expense(entry.expenses,'items',g,()=>buyItem(data,g,it,qty));
 try {
  if(train && trainingCount && tracker.phrase+trainingCount<=phrases.length) {
   let xp=0,ap=0;
   const stages=availableStoneStages(data,g);
   const stone=trainingPolicy==='needed'?chooseTrainingStone(data,g,stages):stages.at(-1);
   for(let i=0;i<trainingCount;i++){
    const result=applyTrainingAnswer(data,g,{kind:'phrase',id:phrases[tracker.phrase++],day:0,due:false,passed:tracker.trainRng()<tracker.accuracy});
    assert.ok(result.awarded);
    xp+=result.xp; ap+=result.ap;
   }
   entry.train={xp,ap,questions:trainingCount,...awardCompositionSet(data,g,{mode:'phrases',count:trainingCount,
     answered:trainingCount,phrases:trainingCount,stoneId:stone.id})};
  }
  if(journalEvery&&tracker.completed>=journalEvery*(tracker.journalDraws+1)){
   const i=tracker.journalDraws++;
   const date=new Date(Date.UTC(2000,0,i+1)).toISOString().slice(0,10);
   recordStudy(g,journalConfig,{date,category:'単語',minutes:60},date);
   const {at,...reward}=drawStudyReward(g,data,journalConfig,i%4===3?'powder':'stone',tracker.journalRng);
   entry.study=reward;
  }
  const reviveCosts=g.party.map(m=>reviveCost(data,m));
  const reviveReserve=recoveryReserve==='party'?sum(reviveCosts):2*Math.max(...reviveCosts);
  for(const [idx,m] of g.party.entries()) {
   if(m.hp<=0 && g.items.revive_salts>0) useItemOutsideBattle(data,g,'revive_salts',idx);
   if(m.hp<=0) expense(entry.expenses,'revive',g,()=>revive(data,g,idx));
   if(m.persist?.length) {
     try {expense(entry.expenses,'cure',g,()=>cureAtTemple(data,g,m));}
     catch(error){entry.cureWarning=error.message;}
   }
   spendAP(m);
   for(const slot of primary){const wear=assignDrop(g,m,slot);if(wear) entry.equipped.push(wear);}
  }
  if(g.party.some(m=>m.hp<maxHp(data,m) || m.mp<maxMp(data,m))) expense(entry.expenses,'inn',g,()=>stayInn(data,g,false));
  if(g.gold<reviveReserve) {
   for(const gear of [...g.storage.gear].filter(e=>e.rarity==='common'&&e.enh===0&&gearDef(data,e).star===1)) {
    expense(entry.expenses,'equipmentSales',g,()=>sellGear(data,g,gear.uid));
    if(g.gold>=reviveReserve)break;
   }
  }
  for(const {item,price} of itemShopStock(data,g)) {
   if(!Object.hasOwn(stocks,item.id)) continue;
   const n=Math.min(stocks[item.id]-(g.items[item.id]??0),Math.floor(Math.max(0,g.gold-reviveReserve)/price));
   if(n>0)buy(item.id,n);
  }
  const unlocked=g.facilities.workshop??1;
  const next=data.facilityRanks.find(row=>Number(row.rank)===unlocked+1);
  if(next&&g.gold-Number(next.invest_cost)>=reviveReserve){
   try {expense(entry.expenses,'workshop',g,()=>facilityUpgrade(data,g,'workshop'));entry.upgrades.push(g.facilities.workshop);}
   catch(error){entry.workshopBlock=error.message;}
  }
  if(building)convertForBuilding(data,g);
  else if(conversionPreview(data,g).some(row=>row.output)) convertMaterials(data,g);
  if(equipShields){
   // One crafted shield for the knight; purchase only with earned supplies and a town revival reserve.
   const knight=g.party.find(m=>m.job==='knight');
   if(knight && !knight.equip.offhand){
    const def=data.equipment.get('great_shield_t1'), price=Number(data.economy.get(1)?.craft_gold);
    if(g.gold-price>=reviveReserve && canEquip(data,knight,'offhand',def).ok && canCraft(data,g,def)){
     expense(entry.expenses,'craft',g,()=>craft(data,g,def,rng));
     const made=g.storage.gear.at(-1);
     equipFromStorage(data,g,knight,'offhand',made.uid);
     entry.craft.push({member:knight.job,id:made.id,star:def.star,cost:price});
    }
   }
  }

  for(const m of g.party){
   const options=[...data.equipment.values()].filter(def=>{
    const slot=def.slot;
    if(preferRank7Brew&&def.star>=7)return false;
    if(!['weapon','body','head','arm'].includes(slot))return false;
    const current=m.equip[slot]&&gearDef(data,m.equip[slot]);
    const sameStarUpgrade=building&&current?.star===def.star&&Boolean(def.recipeId)&&
      !g.party.some(ally=>Object.values(ally.equip).some(item=>item?.id===def.id))&&
      !m.equip[slot]?.crafted&&m.equip[slot]?.enh<3;
    if(current && (current.star>def.star || current.star===def.star&&!sameStarUpgrade ||
      slot==='weapon'&&current.kind!==def.kind || slot!=='weapon'&&current.armorWeight!==def.armorWeight))return false;
    return canEquip(data,m,slot,{id:def.id}).ok && canCraft(data,g,def);
   }).map(def=>({def,price:Number(craftAccess(data,def,g.facilities.workshop)?.recipe?.gold??data.economy.get(def.star)?.craft_gold)}))
   .filter(a=>a.price<=g.gold-reviveReserve).sort((a,b)=>b.def.star-a.def.star || b.price-a.price);
   const choice=options[0];
   if(choice) {
    const equipped=m.equip[choice.def.slot];
    const currentStar=equipped?gearDef(data,equipped).star:null;
    expense(entry.expenses,'craft',g,()=>craft(data,g,choice.def,rng));
    const made=g.storage.gear.at(-1);
    equipFromStorage(data,g,m,choice.def.slot,made.uid);
    entry.craft.push({member:m.job,id:made.id,star:choice.def.star,cost:choice.price,sameStar:currentStar===choice.def.star});
   }
  }
  if(building){
    entry.build=spendOnBuild(data,g,tracker.spendRng,{reserve:reviveReserve,seenReforges:tracker.seenReforges,preferRank7Brew,salvagePolicy});
    for(const [op,paid] of Object.entries(entry.build.byOp))add(entry.expenses,op,paid);
  }
 }catch(error) {entry.block=error.message;}
 const after=state(g);
 return {...entry,apSpent:sum(before.ap)+(entry.train?.ap??0)-sum(after.ap),
   materialsDelta:resources(before.materials,after.materials),itemsDelta:resources(before.items,after.items),gold:after.gold};
}
function findPath(g,target) {
 const season=currentSeasonId(data,{day:g.day+graph.expeditionDays});
 const queue=available(g).map(({stone,key})=>({stone,path:[key],directions:[]}));
 const visited=new Set(queue.map(o=>o.path[0]));
 for(let i=0;i<queue.length;i++){
  const p=queue[i],key=p.path.at(-1);
  if(key===target) return p;
  const syntheticClear=Object.fromEntries(p.path.map(k=>[worldNode(data,k).id,1]));
  for(const exit of exitChoices(data,g,{dungeonId:worldNode(data,key).id,worldClears:syntheticClear,bossDefeated:true},season)){
   if(!exit.open||!exit.to) continue;
   if(exit.to===target&&!exit.target?.key) return {...p,directions:[...p.directions,exit.direction]};
   if(!exit.target?.key||visited.has(exit.target.key)) continue;
   visited.add(exit.target.key);
   queue.push({stone:p.stone,path:[...p.path,exit.target.key],directions:[...p.directions,exit.direction]});
  }
 }
 return null;
}
function battleSummary(s,rng,accuracy) {
 const run=s.run, beforeItems={...s.game.items}, storageBefore={...run.backpack.materials}, floor=run.floor;
 if(run.battlesDone || run.worldVisit>1) prepareNextBattle(data,s.game);
 startNextBattle(data,s);
 if(s.run.state==='bounty_choice') chooseWorldBounty(data,s,bountyChoice,s.run.bountyEncounter.instanceId);
 const b=s.run.battle, ids=b.enemies.map(e=>e.monsterId);
 let questions=0, turns=0, choseBossBuff=false, consumedBossBuff=null;
 const actions={};
 while(nextTurn(data,s.game,b)) {
  if(++turns>1800) throw Error(`Battle exceeded turn cap: ${s.run.dungeonId}/${floor}`);
  if(!prepareQuizAction(data,s.game,b))continue;
  const bossBuff=building&&!choseBossBuff?availableBossBuff(data,s.game,b):null;
  if(bossBuff){choseBossBuff=true;consumedBossBuff=bossBuff.itemId;}
  let options;
  if(excludedSkills.size){
   options=actionOptions(data,s.game,b,b.turn.i);
   options={...options,skills:options.skills.filter(x=>!excludedSkills.has(x.skill.id))};
  }
  const action=bossBuff??chooseAction(data,s.game,b,options);
  const enemyHp=sum(b.enemies.map(e=>Math.max(0,e.hp)));
  setPending(b,action,{wordId:'simulation',reason:'neutral'});
  const correct=rng()<accuracy;
  const resolved=resolvePending(data,s.game,b,correct);
  if(!resolved?.blocked) {
   const key=action.skillId??(action.itemId?'item:'+action.itemId:action.type);
   const stats=actions[key]??={uses:0,correct:0,damage:0};
   stats.uses++;stats.correct+=Number(correct);
   stats.damage+=Math.max(0,enemyHp-sum(b.enemies.map(e=>Math.max(0,e.hp))));
  }
  questions++;run.quiz.asked++;
 }
 const result=afterBattle(data,s);
 const fame=s.game.rankPoints??0, rank=s.game.rank;
 const fameLines=result.result==='win'?[...(s.run?.guildPoints??[])]:[];
 if(s.run)flushPendingLoot(data,s);
 return {floor,ids,boss:b.enemies.some(e=>e.boss&&!e.bounty),bounty:b.enemies.some(e=>e.bounty),result:b.result,
  questions,actions,rounds:b.round,fame,rank,fameLines,xp:sum(result.growth.map(g=>g.xp)),ap:sum(result.growth.map(g=>g.ap)),
  itemsUsed:resources(s.game.items,beforeItems),attemptedBossBuff:consumedBossBuff,gold:result.loot?.gold??0,gear:result.loot?.gear.map(e=>e.id)??[],
  materials:result.loot?Object.fromEntries(result.loot.materials.map(row=>[row.id,row.count])):{},
  priorPackMaterials:s.run?undefined:storageBefore};
}
function traverse(s,target,qualification,rand,answers,accuracy) {
 const before=state(s.game), route=findPath(s.game,target);
 if(!route)return {target,qualification,status:'unreached',reason:'入口未発見または季節・分岐条件',before,battles:[]};
 const battles=[], reached=[], cleared=[];
 try {
  startRun(data,s,{dungeonId:worldNode(data,route.path[0]).id,stoneId:'00',worldStoneId:route.stone,
    seed:Math.floor(rand()*2**32),quizState:{asked:0}});
 } catch (e) {return {target,qualification,status:'blocked',reason:e.message,before,battles:[]};}
 const expeditionFee=s.run.expeditionFee;
 const expeditionSeason=s.run.worldSeason;
 for(const [i,key] of route.path.entries()){
  assert.equal(s.run.dungeonId,worldNode(data,key).id);
  reached.push(key);
  while(s.run?.state==='ready'){
   battles.push({key,...battleSummary(s,answers,accuracy)});
   if(!s.run) return finish('defeated',key);
  }
  if(s.run.state!=='cleared')throw Error(`Unexpected state: ${s.run.state}`);
  cleared.push(key);
  const direction=route.directions[i];
  if(!direction)break;
  const option=exitChoices(data,s.game,s.run,s.run.worldSeason).find(x=>x.direction===direction);
  if(!option?.open){returnToTown(data,s);return finish('blocked',option?.reason??key);}
  if(graph.layout==='map1')surveyWorldExit(data,s,direction,s.run.worldVisit);
  chooseWorldExit(data,s,direction,s.run.worldVisit);
 }
 // ストーン到達もここで帰還して精算。次の出発はストーンの開通を実データから得る。
 returnToTown(data,s);
 return finish('clear',null);
 function finish(status,reason){
  const after=state(s.game), seconds=timing.secondsPerNode*reached.length+
   sum(battles.map(b=>b.questions))*timing.secondsPerBattleQuestion+battles.length*timing.secondsPerBattle;
  return {target,qualification,status,reason,season:expeditionSeason,reached,cleared,route,battles,before,after,
   fees:expeditionFee,seconds,retainedGear:after.storedGear-before.storedGear,retainedMaterials:resources(before.materials,after.materials),netGold:after.gold-before.gold};
 }
}
function legal(season,seed,accuracy){
 const s=new GameSession({storage:new MemoryStorage()});s.startNew(initial(season));
 if(maxMap===5 && !env.EQ_NODE) assert.equal(targets.length,45);
 const runs=[],town=[], reached=new Set(), clear=new Set(), snapshots={};
 const nativeJob=['ascetic','puppeteer'];
 function recordMilestones() {
   if(!apPolicy)return;
   for(const [index, requiredRank] of ['C+','B'].entries()) {
     const level=6+index, job=nativeJob[index], g=s.game;
     if(rankOrder.indexOf(g.rank)<rankOrder.indexOf(requiredRank)||snapshots[requiredRank]?.available)continue;
     const prior={rank:g.rank,level:g.party[0].lv,ap:g.party.map(m=>m.ap),gold:g.gold,temple:g.facilities.temple,visits:town.length,battles:runs.reduce((a,r)=>a+r.battles.length,0)};
     const clone=structuredClone(g);
     try{
       while(clone.facilities.temple<level) facilityUpgrade(data,clone,'temple');
       const fee=jobChangeFee(data,clone.party[0],job);
       changeJob(data,clone,0,job);
       snapshots[requiredRank]={...prior,available:true,fee,remaining:clone.gold,apAfter:clone.party[0].ap};
     } catch(e){
       snapshots[requiredRank]??={...prior,available:false,reason:e.message};
     }
   }
 }
 const tracker={phrase:0,accuracy,completed:0,journalDraws:0,journalRng:rngFor(seed^0x1e36ab4c),trainRng:rngFor(seed^0x35294845),
   seenReforges:new Set(),spendRng:rngFor(seed^0x3a15915b)};
 const rand=rngFor(seed^0x819aff6f), answers=rngFor(seed^0xaff69eca), rng=rngFor(seed^0x1544401e);
 const attempt=(key,why)=>{
  const result=traverse(s,key,why,rand,answers,accuracy);
  runs.push(result);
  result.reached?.forEach(k=>reached.add(k));
  // 戦闘で踏破しても全滅で持ち帰れなかった経路は、周回の成功実績としない。
  if(result.status==='clear'){tracker.completed++;result.cleared.forEach(k=>clear.add(k));}
  return result;
 };
 let farmLeft=auditFarmBudget;
 function earlyFarm() {
   if(farmLeft<=0)return;
   const choices=runs.filter(r=>r.status==='clear'&&r.target.length===2
     && r.target!=='15'&&r.target!=='18'&&r.target!=='27'&&r.target!=='36'&&r.target!=='45'
     && r.netGold>0 && r.battles.length>0);
   const farm=choices.filter(r=>worldNode(data,r.target)?.rank<=4)
     .sort((a,b)=>b.netGold/Math.max(1,b.battles.length)-a.netGold/Math.max(1,a.battles.length))[0];
   if(!farm)return;
   const q=prep(s.game,rng,tracker);town.push({target:farm.target,...q});
   if(q.block)return;
   farmLeft--;
   attempt(farm.target,'budget-repeat');
   recordMilestones();
 }
 for(const node of targets) {
  if(clear.has(node.key))continue;
  const stone=graph.stones.find(a=>a.entries.includes(node.key)&&a.id!==graph.startStone)?.id;
  const reachedRegion=()=>graph.stones.some(a=>s.game.worldJourney.stones.includes(a.id)&&a.entries.some(k=>(worldNode(data,k)?.region??1)===(node.region??1)));
  const missing=(node.region??1)!==1&&!reachedRegion();
  const target=missing?stone:null;
  if(missing&&!target){runs.push({target:node.key,status:'unreached',battles:[],reason:'未到達地域の内部'});continue;}
  for(let n=1;n<=tries;n++){
   recordMilestones();
   const p=prep(s.game,rng,tracker,{train:n>1||!town.length});town.push({target:node.key,attempt:n,...p});
   if(p.block){runs.push({target:node.key,status:'blocked',battles:[],reason:p.block});break;}
   if(target&&!reachedRegion()){
    const access=attempt(target,'unlock');
    if(access.status!=='clear')continue;
    const q=prep(s.game,rng,tracker);town.push({target:node.key,attempt:n,...q});
    if(q.block){runs.push({target:node.key,status:'blocked',battles:[],reason:q.block});break;}
   }
   const r=attempt(node.key,'progress');
   if(r.status==='clear'||r.status==='unreached')break;
   if(n<tries && clear.size && !highOptional.has(node.key)){
    if(apPolicy)earlyFarm();
    const farm=[...clear].reverse().find(k=>worldNode(data,k).rank<=node.rank&&!highOptional.has(k));
    if(farm){
     const q=prep(s.game,rng,tracker);town.push({target:node.key,attempt:n,...q});
     if(!q.block)attempt(farm,'farm');
    }
   }
  }
 }
 recordMilestones();
 const final=state(s.game);
 const farmStart=fameFarmKeys.length?structuredClone(s.game):null;
 let sectorRepeat=null;
 if(extraSectorRuns&&clear.has('45')){
  const entries=[];
  let rank7Brewed=false;
  const brewPreference=()=>sectorPriority==='alchemy'&&!rank7Brewed;
  const actualBrew=shop=>shop.build?.events.some(e=>e.op==='brew'&&/^buff_.*_3$/.test(e.id));
  for(let n=1;n<=extraSectorRuns;n++){
   const shop=prep(s.game,rng,tracker,{train:true,preferRank7Brew:brewPreference()});
   if(actualBrew(shop))rank7Brewed=true;
   const expedition=shop.block?{status:'blocked',reason:shop.block}:traverse(s,'45','sector-repeat',rand,answers,accuracy);
   entries.push({n,shop,expedition});
   if(shop.block)break;
  }
  const finalTown=prep(s.game,rng,tracker,{preferRank7Brew:brewPreference()});
  if(actualBrew(finalTown))rank7Brewed=true;
  sectorRepeat={priority:sectorPriority,rank7Brewed,entries,finalTown,final:state(s.game)};
 }
 const fameFarms=fameFarmKeys.map((key,index)=>{
  if(!clear.has(key))return {key,laps:[],reason:'初回未踏破'};
  // Start each benchmark from the same legally earned state, not from the
  // previous candidate farm, and use the game's real route and rewards.
  const clone=new GameSession({storage:new MemoryStorage()});
  clone.startNew(structuredClone(farmStart));
  const draw=rngFor(seed^0x6d2b79f5^index), response=rngFor(seed^0x2a13b14f^index);
  const farmTracker={...tracker,seenReforges:new Set(tracker.seenReforges),spendRng:rngFor(seed^0x159df097)};
  const laps=[];
  for(let i=0;i<fameFarmLaps&&(!fameFarmUntilS||clone.game.rank!=='S');i++){
   const shop=prep(clone.game,draw,farmTracker);
   if(shop.block){laps.push({status:'blocked',reason:shop.block,battles:[]});break;}
   laps.push(traverse(clone,key,'fame-farm',draw,response,accuracy));
  }
  return {key,laps};
 });
 return {kind:'legal',policy,season:season.id,seed,accuracy,runs,town,reached:[...reached],clear:[...clear],final,sectorRepeat,fameFarms,...(apPolicy?{skillAuditAccess:snapshots}:{})};
}

const standardLevel=Number(env.EQ_STANDARD_LEVEL??15);
const standardStar=Number(env.EQ_STANDARD_STAR??3);
const standardAp=Number(env.EQ_STANDARD_AP??100);
// Optional old save fixture; current rules deliberately ignore these counts.
const standardMastery=Number(env.EQ_STANDARD_MASTERY??0);
assert.ok(Number.isInteger(standardMastery)&&standardMastery>=0);
function normalized(season,seed,accuracy,node){
 assert.ok(Number.isInteger(standardLevel)&& standardLevel>=1&&standardLevel<=Number(data.balance.player.level_cap));
 assert.ok(Number.isInteger(standardStar)&&standardStar>=1&&standardStar<=12);
 assert.ok(Number.isInteger(standardAp)&&standardAp>=0);
 const g=initial(season);
 for(const m of g.party) {
  m.lv=standardLevel;
  m.ap=standardAp;
  for(const slot of ['weapon','body','head','arm']){
   const old=gearDef(data,m.equip[slot]);
   const def=[...data.equipment.values()].filter(a=>a.slot===slot&&a.star===standardStar&&!a.unique&&!a.recipeId
    && (slot==='weapon'?a.kind===old.kind:a.armorWeight===old.armorWeight)).sort((a,b)=>a.itemLv-b.itemLv||a.id.localeCompare(b.id))[0];
   assert.ok(def,`No fixed comparison piece for ${slot}`);
   m.equip[slot]=makeGear(g,def.id);
  }
  if(standardMastery) m.mastery={[gearDef(data,m.equip.weapon).kind]:standardMastery};
  for(let pass=0;pass<3;pass++) spendAP(m);
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);
 }
 // Synthetic comparison only: shared level/AP/gear/bag and direct-entry access are stipulated up front.
 // The real encounter, rewards and town settlement are still used; this does not model earning the kit.
 g.worldJourney.visited.push(node.key);
 Object.assign(g.items,stocks);
 const s=new GameSession({storage:new MemoryStorage()});s.startNew(g);
 const result=traverse(s,node.key,'standard',rngFor(seed^0x819aff6f),rngFor(seed^0xaff69eca),accuracy);
 return {kind:'standard',season:season.id,accuracy,seed,node:node.key,level:standardLevel,star:standardStar,ap:standardAp,...result};
}
function rates(list){
 if(!list.length)return null;
 const minutes=sum(list.map(a=>a.seconds??0))/60;
 const battles=list.flatMap(a=>a.battles);
 const grossGold=sum(battles.map(b=>b.gold)); const netGold=sum(list.map(a=>a.netGold??0));
 const xp=sum(battles.map(b=>b.xp))/6, ap=sum(battles.map(b=>b.ap))/6;
 const matGross={},matRetained={},consumed={},gearGross={};
 for(const b of battles){
  for(const [id,qty] of Object.entries(b.materials))add(matGross,id,qty);
  for(const [id,qty] of Object.entries(b.itemsUsed))add(consumed,id,qty);
  for(const id of b.gear)add(gearGross,id,1);
 }
 for(const a of list) for(const [id,qty] of Object.entries(a.retainedMaterials??{}))add(matRetained,id,qty);
 const total=quantities=>sum(Object.values(quantities));
 const retainedGear=sum(list.map(a=>a.retainedGear??0));
 const rate=n=>minutes>0?n/minutes:null;
 const clear=list.filter(a=>a.status==='clear');
 return {samples:list.length,clears:clear.length,winRate:clear.length/list.length,battles:battles.length,
  questions:sum(battles.map(b=>b.questions)),minutes,
  meanClearMinutes:mean(clear.map(a=>a.seconds/60)),meanClearQuestions:mean(clear.map(a=>sum(a.battles.map(b=>b.questions)))),
  meanClearHpRemaining:mean(clear.map(a=>a.after.meanHp)),meanClearMpRemaining:mean(clear.map(a=>a.after.meanMp)),
  meanDeadOnReturn:mean(list.filter(a=>a.after).map(a=>a.after.incapacitated)),
  grossGold,netGold,xpPerMember:xp,apPerMember:ap,matGross,matRetained,consumed,gearGross,retainedGear,
  perMinute:{grossGold:rate(grossGold),netGold:rate(netGold),xpPerMember:rate(xp),apPerMember:rate(ap),
   grossMaterials:rate(total(matGross)),retainedMaterials:rate(total(matRetained)),
   grossGear:rate(total(gearGross)),retainedGear:rate(retainedGear),
   powder:rate(matRetained.enchant_powder??0),stones:rate(sum(Object.entries(matRetained)
     .filter(([id])=>/^enhancement_stone_[1-5]$/.test(id)).map(([,n])=>n)))},
 };
}
// Freeze provenance before the sampling loop, not after a long run has finished.
const runSourceFingerprint=sourceFingerprint();
const runMeasurementFingerprint=createHash('sha256').update(readFileSync(new URL(import.meta.url)))
 .update(readFileSync(new URL('./spend-policy.mjs',import.meta.url))).digest('hex');
const runs=[],standards=[];
for(const accuracy of accuracies) for(const season of seasons) for(let n=0;n<samples;n++) {
 const seed=217903+data.seasons.indexOf(season)*99109+n*7919;
 if(mode!=='standard') {
  const result=legal(season,seed,accuracy);runs.push(result);
  console.error(JSON.stringify({kind:'legal',season:season.id,accuracy,seed,clear:result.clear.length,reached:result.reached.length,maxLevel:Math.max(...result.final.level)}));
 }
 if(mode!=='legal')for(const node of targets)standards.push(normalized(season,seed,accuracy,node));
}
const aggregate=targets.map(node=>{
 const asAttempt=run=>run.battles.length>0;
 const all=runs.flatMap(r=>r.runs);
 const direct=all.filter(r=>r.target===node.key&&r.qualification==='progress');
 const fixed=standards.filter(r=>r.target===node.key);
 return {key:node.key,id:node.id,region:node.region??1,star:node.rank,optional:highOptional.has(node.key),
  legal:{runs:runs.length,reached:runs.filter(r=>r.reached.includes(node.key)).length,
   cleared:runs.filter(r=>r.clear.includes(node.key)).length,unreached:runs.filter(r=>!r.reached.includes(node.key)).length,
   attempts:rates(direct.filter(asAttempt)),status:direct.map(r=>r.status),byAccuracy:accuracies.map(accuracy=>({accuracy,
    reached:runs.filter(r=>r.accuracy===accuracy&&r.reached.includes(node.key)).length,
    cleared:runs.filter(r=>r.accuracy===accuracy&&r.clear.includes(node.key)).length,
    attempts:rates(runs.filter(r=>r.accuracy===accuracy).flatMap(r=>r.runs)
     .filter(r=>r.target===node.key&&r.qualification==='progress'&&asAttempt(r)))}))},
  standardized:fixed.length?accuracies.map(accuracy=>({accuracy,rewards:rates(fixed.filter(r=>r.accuracy===accuracy&&asAttempt(r))),
   nonBattleStops:fixed.filter(r=>r.accuracy===accuracy&&!asAttempt(r)).map(r=>({season:r.season,status:r.status,reason:r.reason}))})):null
 };
});
const legalTotals=runs.map(r=>{
 const expenses={};
 for(const a of r.town)for(const [k,v] of Object.entries(a.expenses))add(expenses,k,v);
 const combat=rates(r.runs.filter(x=>x.battles.length));
 const equipFromStock=r.town.flatMap(x=>x.equipped).length;
 const crafts=r.town.flatMap(x=>x.craft).length;
 const training=r.town.map(x=>x.train).filter(Boolean);
 const trainingQuestions=sum(training.map(x=>x.questions));
 const minutes=(r.town.length*timing.secondsPerTownVisit+trainingQuestions*timing.secondsPerTrainingPrompt)/60+(combat?.minutes??0);
 const totalGoldDelta=r.final.gold-Number(data.balance.new_game.gold);
 const build=r.town.flatMap(t=>t.build?.events??[]);
 const spendCounts={}, houseMaterials={}, refusals={};
 for(const event of build){
   add(spendCounts,event.op,1);
   for(const [id,qty] of Object.entries(event.materials))add(houseMaterials,id,qty);
 }
 for(const visit of r.town)for(const [reason,n] of Object.entries(visit.build?.blocked??{}))add(refusals,reason,n);
 return {seed:r.seed,accuracy:r.accuracy,season:r.season,reached:r.reached.length,cleared:r.clear.length,battle:combat,
  expenses,equipFromStock,crafts,training,study:r.town.map(t=>t.study).filter(Boolean),spendCounts,houseMaterials,refusals,apSpent:sum(r.town.map(t=>t.apSpent)),minutes,netGold:totalGoldDelta,
  timeIncludingTownAndTraining:minutes?{netGoldPerMinute:totalGoldDelta/minutes,
   xpPerMemberPerMinute:((combat?.xpPerMember??0)+sum(training.map(t=>t.xp))/6)/minutes,
   apPerMemberPerMinute:((combat?.apPerMember??0)+sum(training.map(t=>t.ap))/6)/minutes,
   carriedMaterialsPerMinute:sum(Object.values(r.final.materials))/minutes}:null};
});
const out={...(apPolicy?{skillAuditPolicy:{apPolicy,auditFarmBudget,step6:true,step6Fingerprint:createHash('sha256').update(JSON.stringify(readJson('world_enemy_redesign.json'))).digest('hex')}}:{}),ruleset,armorPreview:data.equipmentRules.activeArmorGeneration === 1,partyPreset,economyPolicy,trainingPolicy,extraSectorRuns,sectorPriority,sourceFingerprint:runSourceFingerprint,measurementFingerprint:runMeasurementFingerprint,mode,layout,seasons:seasons.map(x=>x.id),accuracies,samples,tries,trainingCount,
 timing,equipShields,fameFarmKeys,fameFarmLaps,fameFarmUntilS,optionalBountyPolicy:bountyChoice,journalEvery,recoveryReserve,salvagePolicy,earlyStoneRates,excludedSkills:[...excludedSkills],
 standardKit:{level:standardLevel,star:standardStar,ap:standardAp,legacyMasteryKills:standardMastery,rarity:'common',enhancement:0},
 aggregate,legalTotals,legal:runs,standard:standards};
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(out,null,2)+'\n');
else console.log(JSON.stringify({sourceFingerprint:out.sourceFingerprint,layout,mode,ruleset,partyPreset,aggregate,legalTotals},null,2));
