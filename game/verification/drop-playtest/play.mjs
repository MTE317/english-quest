// Reproducible campaign using actual game rules; never changes release flags or saves.
import assert from 'node:assert/strict';
import { buildGameData } from '../../js/gamedata.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';
import { MemoryStorage, readJson, seededRng } from '../../tests/helpers.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { afterBattle, chooseWorldBounty, returnToTown, startNextBattle, startRun, travelWorldExit } from '../../js/dungeon.js';
import { exitChoices } from "../../js/world-journey.js";
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { aptitudeGrade, canEquip, equipRecommended, gearDef, maxHp, maxMp, SLOTS } from '../../js/character.js';
import { availableJobs, changeJob, learnAndEquipSkill, learnBlock } from '../../js/growth.js';
import { goldJobCandidates, goldJobUnlockFee, unlockJob } from '../../js/temple.js';
import { availableAlchemyRecipes, brew, canBrew, dismantle, enhance, enhanceQuote, enchant, reroll } from '../legacy-adventure-v3/workshop.js';
import { availableStones } from '../../js/workshop-materials.js';
import { revive, reviveCost, sellGear, sellPrice, stayInn } from '../../js/town.js';
import { feeTier } from '../legacy-town/legacy-town.mjs';
import { drawStudyReward, journalStatus, recordStudy } from '../../js/study-journal.js';
import { chooseAction } from '../../../sim/balance.mjs';
import { rerollBlockReason } from '../../js/enchantment-roll.js';
const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
raw.balance.loot_refresh.rarityFirst.enabled=true;
const data=buildGameData(raw);
const study=readJson('study_rewards.json');
const checkpoints=[10,30,50,100,300];
const args=process.argv.slice(2);
const get=(name,otherwise)=>args.find(x=>x.startsWith('--'+name+'='))?.split('=')[1]??otherwise;
const perCase=Number(get('samples',8)), limit=Number(get('battles',50));
assert.ok(Number.isSafeInteger(perCase)&&perCase>=1&&Number.isSafeInteger(limit)&&limit>=1);
const base={rate:.8,hours:0,incense:false,craft:true,jobs:false};
const cases={
 base, rate60:{...base,rate:.6}, rate100:{...base,rate:1},
 journal1:{...base,hours:1}, journal2:{...base,hours:2},
 incense:{...base,incense:true}, unenhanced:{...base,craft:false}, jobs:{...base,jobs:true},
 combined:{...base,hours:2,incense:true,jobs:true},
 recovery:{...base,recovery:true},
};
const selected=String(get('case',Object.keys(cases).filter(k=>k!=='recovery').join(','))).split(',');
assert.ok(selected.every(x=>x in cases));
const categories={mana:/^mana_star_/,stone:/^enhancement_stone_\d+$/,fragment:/^enhancement_stone_fragment_/,powder:/^enchant_powder$/,essence:/^essence_/};
const add=(m,k,x)=>{if(x)m[k]=(m[k]??0)+x;};
function stock(g) { return Object.fromEntries(Object.entries(categories).map(([k,re])=>[k,Object.entries(g.storage.materials).filter(([id])=>re.test(id)).reduce((n,[,x])=>n+x,0)])) }
function campaign(opts, seed) {
 const s=new GameSession({storage:new MemoryStorage()}), rng=seededRng(seed^0x948219cf), answer=seededRng(seed^0x1e64c297);
 s.startNew(createNewGame(data,defaultPartySpecs(data)));
 const initGold=s.game.gold;
 const a={battles:0,trips:0,wins:0,wipes:0,asked:0,firstGrass:null,firstGear:0,ordinary:{count:0,questions:0,rounds:0},gram:{count:0,wins:0,questions:0,rounds:0},found:0,carries:0,eligible:0,equipped:0,sold:0,dismantled:0,firstSix:null,firstUnlock:null,firstStar2:null,changedUse:0,visitedRanks:{},snapshots:{},economy:{},halt:null,originSpan:[]};
 const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();
 let current=[], target='grass', gotGram=false, restock=0;
 const track=(kind,fn)=>{
  const g=s.game, before=stock(g), gold=g.gold;
  const x=fn(), after=stock(s.game);
  const m=a.economy[kind]??={};
  add(m,'gold',s.game.gold-gold);
  for(const k of Object.keys(before))add(m,k,after[k]-before[k]);
  return x;
 };
 const saved=()=>{
  const g=s.game;
  return {gold:g.gold,stock:stock(g),economy:structuredClone(a.economy),rank:g.rank,level:g.party[0].lv,
   gearAboard:g.party.map(m=>Object.values(m.equip).filter(x=>x&&gearDef(data,x).star>0).length),catalog:g.catalog?.gear?.length??0, monsterCatalog:g.catalog?.monsters?.length??0,
   trips:a.trips, wins:a.wins, wipes:a.wipes, gearCarried:a.carries, gearEquipped:a.equipped};
 };
 const activeSlots=()=>s.game.party.flatMap(m=>Object.values(m.equip)).filter(Boolean);
 const usable=(item,party=s.game.party)=>party.some(m=>SLOTS.some(slot=>canEquip(data,m,slot,item).ok));
 function town() {
  const g=s.game;
  let liquidated=false;
  function affordable(cost){
   if(opts.recovery&&g.gold<cost&&!liquidated){
    const reserve=g.storage.gear.filter(it=>!it.enh&&!it.locked&&!it.starterIssued)
     .sort((a,b)=>sellPrice(data,b)-sellPrice(data,a)||a.uid-b.uid)[0];
    if(reserve){track('reserveSale',()=>sellGear(data,g,reserve.uid));a.sold++;liquidated=true;}
   }
   return g.gold>=cost;
  }
  for(const [i,m] of g.party.entries())if(m.hp<=0){
   if(!affordable(reviveCost(data,m)))return false;
   track('revive',()=>revive(data,g,i));
  }
  if(g.party.some(m=>m.hp<maxHp(data,m)||m.mp<maxMp(data,m))) {
   if(!affordable(data.economy.get(feeTier(data,g)).inn_cheap))return false;
   track('inn',()=>stayInn(data,g,false));
  }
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
  for(const m of g.party){
   const id=m.job+'_A01', skill=data.skills.get(id);
   if(skill&&!m.learned.includes(id)&&!learnBlock(data,m,skill))learnAndEquipSkill(data,m,id);
   equipRecommended(data,g,m);
  }
  for(const item of activeSlots()) {
   if(found.has(item.uid)&&!kept.has(item.uid)){kept.add(item.uid);a.equipped++;}
   if(['legendary','artifact','origin'].includes(item.rarity)&&!prestigious.has(item.uid))prestigious.set(item.uid,a.battles);
  }
  const now=new Set(activeSlots().map(x=>x.uid));
  for(const [uid,from] of prestigious)if(!now.has(uid)){a.originSpan.push(a.battles-from);prestigious.delete(uid);}
  if(!a.firstSix&&g.party.every(m=>m.equip.weapon&&gearDef(data,m.equip.weapon).star>0))a.firstSix={battles:a.battles,trips:a.trips};
  // Keep the top reserve of each category; deterministic rotate sale/salvage otherwise.
  const reserve=new Set();
  for(const item of [...g.storage.gear].sort((x,y)=>gearDef(data,y).star-gearDef(data,x).star||y.uid-x.uid)) {
   const def=gearDef(data,item), key=def.kind??def.slot;
   if(!reserve.has(key)){reserve.add(key);continue;}
   if(item.enh>0||item.locked)continue;
   if((a.sold+a.dismantled)%2===0){track('sellGear',()=>sellGear(data,g,item.uid));a.sold++;}
   else {track('dismantle',()=>dismantle(data,g,item));a.dismantled++;}
  }
  if(opts.craft){
   const chosen=g.party.map(m=>m.equip.weapon).filter(Boolean).sort((x,y)=>x.enh-y.enh);
   for(const item of chosen){
    const q=enhanceQuote(data,g,item);
    if(q?.unlocked&&item.enh<3&&g.gold-q.price>=500&&availableStones(g,q.stone)>=q.stone.count
       &&(!q.basicMaterials||q.basicMaterials.options.length))track('enhance',()=>enhance(data,g,item,rng));
   }
   const first=chosen.find(item=>Object.keys(item.affixes??{}).length&&item.dropRarityGeneration&&g.gold>=650&&g.storage.materials.enchant_powder>=3);
   if(first){
    const valid=Object.keys(first.affixes).find(key=>!rerollBlockReason(data,gearDef(data,first),first,key));
    if(a.trips%3===0)track('enchant',()=>enchant(data,g,first,null,rng));
    else if(valid)track('reroll',()=>reroll(data,g,first,valid,rng));
   }
  }
  return true;
 }
 function journal(){
  if(!opts.hours)return;
  const date=new Date(Date.UTC(2025,0,a.trips)).toISOString().slice(0,10);
  recordStudy(s.game,study,{date,category:study.categories[0],minutes:60*opts.hours},date);
  while(journalStatus(s.game,study).available)track('study',()=>drawStudyReward(s.game,data,study,'stone',rng));
 }
 function settle(){
  const bag=s.run.backpack;
  for(const item of bag.gear){a.carries++;found.add(item.uid);if(usable(item))a.eligible++;known.add(item.id);}
  const memo=a.economy.battleRewards??={};
  add(memo,'gold',s.run.earned.gold??0);
  for(const [key,re] of Object.entries(categories))add(memo,key,Object.entries(bag.materials).filter(([id])=>re.test(id)).reduce((n,[,q])=>n+q,0));
  returnToTown(data,s);
 }
 const exit=(predicate)=>{
  const r=s.run, out=exitChoices(data,s.game,r,r.worldSeason).find(x=>x.open&&predicate(x));
  if(!out)return false;
  travelWorldExit(data,s,out.direction,r.worldVisit);
  return true;
 };
 for(let loops=0;a.battles<limit&&loops<limit*2;loops++){
  if(!town()){a.halt='cant afford recovery';break;}
  a.trips++;
  journal();
  const g=s.game;
  let incense;
  if(opts.incense){
   const item=target==='map2'?'drop_incense_weapon_2':'drop_incense_weapon_1';
   const recipe=availableAlchemyRecipes(data,g).find(r=>r.result===item);
   if(!g.items[item]&&recipe&&canBrew(data,g,recipe))track('brew',()=>brew(data,g,recipe));
   if(g.items[item])incense=item;
  }
  let stone=data.worldRoutes.startStone;
  let destination='map1_grassland';
  if(target==='map2'&&g.worldJourney.stones.includes('map_stone_2')){
   const map2=data.worldRoutes.stones.find(n=>n.id==='map_stone_2');
   const node=data.worldRoutes.nodes.find(n=>n.key===map2.entries[0]);
   if(node){stone=map2.id;destination=node.id;}
  }
  track('departure',()=>startRun(data,s,{dungeonId:destination,stoneId:'00',worldStoneId:stone,dropIncenseId:incense,seed:(rng()*4294967296)>>>0}));
  if(incense)add(a.economy.incense??={},incense,1);
  current=[];
  while(s.run&&a.battles<limit){
   const r=s.run;
   if(r.state==='cleared'){
    if(target==='well'&&r.dungeonId==='map1_grassland'&&exit(x=>x.target?.id==='map1_well'))continue;
    if(target==='road'&&r.dungeonId==='map1_grassland'&&exit(x=>x.target?.id==='map1_highway'))continue;
    if(target==='road'&&r.dungeonId==='map1_highway'&&!r.worldFrontier){exit(x=>x.to==='map_stone_2');}
    if(target==='road'&&r.worldFrontier==='map_stone_2')target='map2';
    if(a.trips===1){a.firstGrass=true;a.firstGear=r.backpack.gear.length;}
    settle();
    if(target==='grass')target='well';
    else if(target==='well'&&gotGram)target='road';
    else if(target==='restock'&&!--restock)target='map2';
    break;
   }
   startNextBattle(data,s);
   if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
   const b=s.run.battle;
   const gram=b.enemies.some(e=>e.monsterId==='map1_well_keeper');
   if(!a.firstStar2&&data.dungeons.get(s.run.dungeonId).rank>=2)a.firstStar2={battles:a.battles+1,trips:a.trips};
   let asked=0, ticks=0;
   while(!b.result&&asked<300&&ticks++<1500){
    const turn=nextTurn(data,s.game,b);
    if(!turn)break;
    if(!prepareQuizAction(data,s.game,b))continue;
    const action=chooseAction(data,s.game,b,actionOptions(data,s.game,b,b.turn.i));
    setPending(b,action,{wordId:'synthetic-answer'});
    resolvePending(data,s.game,b,answer()<opts.rate);
    asked++;
   }
   if(!b.result){a.halt='battle timeout';break;}
   const record=gram?a.gram:a.ordinary;
   record.count++;record.questions+=asked;record.rounds+=b.round;
   a.battles++;a.asked+=asked;
   if(b.result==='win'){a.wins++;if(gram){a.gram.wins++;gotGram=true;}}
   const res=afterBattle(data,s);
   const n=res.loot?.gear?.length??0;
   a.found+=n;current.push(n);
   if(!s.run){
    a.wipes++;if(a.trips===1)a.firstGrass=false;
    if(opts.recovery&&target==='map2'){target='restock';restock=2;}
   }
   if(checkpoints.includes(a.battles))a.snapshots[a.battles]=saved();
  }
  if(a.halt) break;
  // Settle a completed node when the reporting horizon lands exactly on its last fight.
  if(s.run?.state==='cleared'&&a.battles===limit){
   if(a.trips===1){a.firstGrass=true;a.firstGear=s.run.backpack.gear.length;}
   settle();
  }
 }
 if(!s.run&&!a.halt)town();
 a.final=saved();
 if(checkpoints.includes(a.battles))a.snapshots[a.battles]=a.final;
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
const results={limit,perCase,results:{}};
for(const name of selected){
 const rows=[];
 for(let i=0;i<perCase;i++)rows.push(campaign(cases[name],Math.imul(i+1,0x9e3779b1)>>>0));
 results.results[name]={...cases[name],summary:summary(rows),runs:rows};
}
console.log(JSON.stringify(results,null,2));
