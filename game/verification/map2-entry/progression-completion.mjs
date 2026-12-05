import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { buyGear, buyItem, revive, stayInn, gearShopStock, reviveCost, sellGear } from '../../js/town.js';
import { canCraft, craft, facilityUpgrade } from '../../js/workshop.js';
import { learnSkill, equipSkill, learnBlock, equipBlock, upgradeSkillBlock, upgradeSkill } from '../../js/growth.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot, surveyWorldExit, chooseWorldExit, returnToTown, useItemOutsideBattle } from '../../js/dungeon.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { maxHp, maxMp, equipFromStorage, equipRecommended, gearDef, canEquip } from '../../js/character.js';
import { worldNode, worldEntries } from '../../js/world-journey.js';
import { MemoryStorage } from '../../tests/helpers.js';

const d=loadData({worldLayout:'map2'}), origin='map_stone_origin', stone2='map_stone_2';
const route={
 '01':[['01']], '08':[['01','forward'],['08','forward']],
 '10':[['10']], '05':[['10','left'],['05','left']],
 '09':[['10','forward'],['09']], '07':[['10','forward'],['09','forward'],['07']],
  '16':[['10','right'],['16']], '17':[['10','right'],['16','forward'],['17']],
 '17-cat':[['10','left'],['05','right'],['17']],
 '18':[['10','right'],['16','right'],['18']],
 '11':[['10','forward'],['09','forward'],['07','forward'],['11','forward']],
 '12':[['10','forward'],['09','forward'],['07','right'],['12','forward']],
};
const mode=process.env.EQ_PATH ?? 'main';
const order={
  main:process.env.EQ_12_FIRST==='1'?['08','10','09','07','05','12','11']:['08','10','09','07','05','11','12'],
  wetland:['08','10','16','17','18'], catacombs:['08','10','09','07','05','17-cat'],
  preparedWetland:['08','10','09','07','05','16','17','18'],
}[mode];
assert.ok(order);
const restock={potion:5,ether:3,revive_salts:2,antidote:2};
const kit={warrior:['greatsword_t1','heavy_body_t1'],knight:['sword_t1','heavy_body_t1'],white_mage:['staff_t1','light_body_t1'],thief:['dagger_t1','light_body_t1'],hunter:['bow_t1','medium_body_t1'],black_mage:['tome_t1','light_body_t1']};
function invest(m){
 for(const sk of [...d.skills.values()].filter(x=>x.job===m.job&&!x.isFinal)){
   if(!learnBlock(d,m,sk)) learnSkill(d,m,sk.id);
   if(!equipBlock(d,m,sk)) equipSkill(d,m,sk.id);
 }
 for(const id of m.loadout?.actions??[]){
   const skill=d.skills.get(id);
   if(skill) while(!upgradeSkillBlock(d,m,skill)) upgradeSkill(d,m,id);
 }
}
function initial(season,profile){
 const game=createNewGame(d,defaultPartySpecs(d));
 game.day=1+d.seasons.indexOf(season)*(d.balance.calendar?.days_per_month??30);
 for(const m of game.party){
   for(const [i,slot] of ['weapon','body'].entries()){
     if(!profile&&slot==='body'&&['white_mage','thief','black_mage'].includes(m.job)) continue;
     const g=buyGear(d,game,kit[m.job][i]); equipFromStorage(d,game,m,slot,g.uid);
   }
   invest(m);
 }
 for(const [id,n] of Object.entries({potion:3,ether:2,revive_salts:1,antidote:1})) buyItem(d,game,id,n);
 return game;
}
const spent=(g,f)=>{const old=g.gold;f();return old-g.gold;};
function prepare(g,rng,records){
 let expenses={revive:0,inn:0,restock:0,facility:0,shop:0,craft:0}, bought=[], crafted=[];
 // No loans, no injected items or funds. A town trip uses live storage and market.
 try{
   for(const [index,m] of g.party.entries()){
     if(m.hp<=0 && g.items.revive_salts>0) useItemOutsideBattle(d,g,'revive_salts',index);
     if(m.hp<=0) expenses.revive+=spent(g,()=>revive(d,g,index));
     invest(m); if(g.storage.gear.length) equipRecommended(d,g,m);
   }
   expenses.inn+=spent(g,()=>stayInn(d,g,false));
 }catch(e){return {block:e.message,expenses};}
 for(const [id,n] of Object.entries(restock)){
   let count=Math.max(0,n-(g.items[id]??0));
   while(count>0) {
     try {expenses.restock+=spent(g,()=>buyItem(d,g,id,count));break;}
     catch(e){if(e.message!=='お金が足りない') break;count--;}
   }
 }
 const reserve=3*g.party.reduce((z,m)=>Math.max(z,reviveCost(d,m)),0);
 if(g.gold<reserve) for(const gear of [...g.storage.gear].filter(x=>x.rarity==='common'&&gearDef(d,x).star===1)){
   const def=gearDef(d,gear);
   if(g.party.some(m=>canEquip(d,m,def.slot,gear).ok&&!m.equip[def.slot])) continue;
   sellGear(d,g,gear.uid); if(g.gold>=reserve) break;
 }
 // Keep enough gold for two revivals. Attempt each meaningful unlock once per visit.
 for(const facility of ['equipment_shop','workshop']) {
   const row=d.facilityRanks.find(r=>Number(r.rank)===(g.facilities[facility]??1)+1);
   if(!row||g.gold-reserve<Number(row.invest_cost)) continue;
   try{expenses.facility+=spent(g,()=>facilityUpgrade(d,g,facility));}
   catch(e){records.upgradeBlocks[e.message]=(records.upgradeBlocks[e.message]??0)+1;}
 }
 const inventory=gearShopStock(d,g).sort((a,b)=>b.star-a.star||a.price-b.price);
 const order=['weapon','body','arm','head'];
 for(const m of g.party){
   for(const slot of order){
     const current=m.equip[slot]&&gearDef(d,m.equip[slot]);
     const compatible=def=>def.slot===slot&&(!current||def.star>current.star)
           &&(slot==='weapon'?(!current||def.kind===current.kind):true)
           &&canEquip(d,m,slot,{id:def.id}).ok;
     const shop=inventory.find(x=>x.price<=g.gold-reserve&&compatible(x.def));
     if(shop){
       expenses.shop+=spent(g,()=>{const gear=buyGear(d,g,shop.def.id);equipFromStorage(d,g,m,slot,gear.uid);});
       bought.push(shop.def.id);
     }
   }
   // At most one legal craft per character/visit, without using a synthetic item.
   const available=[...d.equipment.values()].filter(def=> {
     const curr=m.equip[def.slot]&&gearDef(d,m.equip[def.slot]);
     return order.includes(def.slot)&&(!curr||def.star>curr.star)
       &&(def.slot!=='weapon'||!curr||def.kind===curr.kind)
       &&canEquip(d,m,def.slot,{id:def.id}).ok&&canCraft(d,g,def);
   }).sort((a,b)=>b.star-a.star);
   const def=available.find(def=>Number(d.recipes.find(r=>r.id===def.id)?.gold??d.economy.get(def.star)?.craft_gold)<=g.gold-reserve);
   if(def){
     expenses.craft+=spent(g,()=>{craft(d,g,def,rng);equipFromStorage(d,g,m,def.slot,g.storage.gear.at(-1).uid);});
     crafted.push(def.id);
   }
 }
 records.preparations.push({expenses,bought,crafted,reserve,gold:g.gold,rank:g.rank,facility:{...g.facilities}});
 return {};
}
function actual({season,seed,tries=3,profile=null}){
 const s=new GameSession({storage:new MemoryStorage()}), g=initial(season,profile);
 const r={season:season.id,seed,completed:[],tries:[],battles:[],preparations:[],upgradeBlocks:{},questions:0};
 const random=rngFor(seed^0x819aff6f), answers=rngFor(seed^0xaff69eca), purchases=rngFor(seed^0x1544401e);
 if(profile){
   // Fixture only: exact entrance warp and fixed target floors, Lv granted but existing ★1 kit, base AP, and original money.
   g.worldJourney.visited.push(profile.full?'16':profile.key);
   for(const m of g.party){m.lv=profile.lv;m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
 }
 s.startNew(g);
 const stat=()=>({level:s.game.party.map(m=>m.lv),ap:s.game.party.map(m=>m.ap),gold:s.game.gold,
   star:s.game.party.map(m=>Object.fromEntries(Object.entries(m.equip).filter(([,it])=>it).map(([slot,it])=>[slot,gearDef(d,it).star]))),
   rank:s.game.rank, materials: {...s.game.storage.materials}});
 function available(key){
   return [origin,stone2].find(st=>worldEntries(d,s.game,st).some(n=>n.key===key));
 }
 function run(target,why){
   const steps=route[target];
   const initialIndex=steps.findLastIndex(([key])=>available(key));
   if(initialIndex<0) return {ok:false,reason:'入口未発見',key:target};
   const start=steps[initialIndex][0];
   startRun(d,s,{dungeonId:worldNode(d,start).id,worldStoneId:available(start),stoneId:'00',seed:Math.floor(random()*2**32),quizState:{asked:0}});
   const began=stat(), asked=r.questions;
   for(const [key,direction] of steps.slice(initialIndex)){
     const node=worldNode(d,key);
     assert.equal(s.run.dungeonId,node.id);
     if(profile&&!profile.full){
       // Only the stated synthetic boss floor is staged; the actual fixed battle still comes from live runtime.
       s.run.floor=profile.floor;
     }
     while(s.run?.state==='ready'){
       if(s.run.battlesDone) prepareNextBattle(d,s.game);
       const floor=s.run.floor;
       startNextBattle(d,s);
       if(s.run.state==='bounty_choice') chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
       const b=s.run.battle;
       const attackFactor=profile?.attackFactor??Number(process.env.EQ_TRIAL_VALSTORM_FACTOR??1);
       if(b.enemies[0].monsterId==='map2_trail_valstorm'&&attackFactor!==1){
         b.enemies[0].str*=attackFactor;
         b.enemies[0].mag*=attackFactor;
       }
       let iter=0, bq=0, ids=b.enemies.map(e=>e.monsterId);
       while(nextTurn(d,s.game,b)){
         assert.ok(++iter<=1500,`limit ${key}/${floor}/${seed}`);
         if(!prepareQuizAction(d,s.game,b))continue;
         setPending(b,chooseAction(d,s.game,b),{wordId:'synthetic',reason:'neutral'});
         resolvePending(d,s.game,b,answers()<.8);
         r.questions++;bq++;s.run.quiz.asked++;
       }
       afterBattle(d,s);
       r.battles.push({why,key,floor,result:b.result,questions:bq,ids});
       if(!s.run) return {ok:false,key,floor,ids,asked:r.questions-asked,began};
       flushPendingLoot(d,s);
       if(profile&&!profile.full) return {ok:b.result==='win',key,floor,asked:r.questions-asked,began};
     }
     assert.equal(s.run.state,'cleared');
     if(direction){
       surveyWorldExit(d,s,direction,s.run.worldVisit);
       chooseWorldExit(d,s,direction,s.run.worldVisit);
     }
   }
   returnToTown(d,s);
   return {ok:true,key:target,asked:r.questions-asked,began,settled:stat()};
 }
 if(profile) return run(profile.key,'synthetic');
 // One departure and bounded retries per milestone. On failure, replay highest prior clear for income,
 // XP/AP and materials, then restock/equip before retrying. Do not chain into a new milestone when town is available.
 for(const target of order){
   let fulfilled=false;
   for(let attempt=1;attempt<=tries;attempt++){
     if(r.tries.length){
       const prep=prepare(s.game,purchases,r);
       if(prep.block){r.tries.push({target,attempt,reason:prep.block});break;}
     }
     const result=run(target,'progress');
     r.tries.push({target,attempt,...result});
     if(result.ok){r.completed.push(target);fulfilled=true;break;}
     if(attempt<tries){
       let farm=r.completed.at(-1)??'01';
       // A failure in the fallback spends a real attempt; no checkpoint restore.
       if(prepare(s.game,purchases,r).block) break;
       const result=run(farm,'farm');
       r.tries.push({target:farm,attempt,farm:true,...result});
     }
   }
   if(!fulfilled){
     r.block=target;
     if(['08','10','09','07','16'].includes(target)) break;
   }
 }
 return r;
}
const samples=Number(process.env.EQ_SAMPLES??2), runSynthetic=process.env.EQ_SYNTH==='1';
const reservoirFixture=process.env.EQ_RESERVOIR_FIXTURE==='1';
const runs=[];
if(process.env.EQ_SENSITIVITY!=='1'&&!reservoirFixture) for(const [i,season] of d.seasons.entries()) for(let n=0;n<samples;n++){
 const r=actual({season,seed:172903+i*99109+n*7919});
 runs.push(r);console.log(JSON.stringify({season:season.id,index:n,completed:r.completed,block:r.block,questions:r.questions}));
}
let synthetic=[];
if(reservoirFixture){
 for(const lv of [12,16,18,20]){
   const trials=[];
   for(const [i,season] of d.seasons.entries()) for(let n=0;n<samples;n++) trials.push(actual({season,seed:572903+i*99109+n*7919,profile:{key:'18',floor:1,lv,full:true}}));
   synthetic.push({key:'18-via16',lv,runs:trials.length,wins:trials.filter(x=>x.ok).length,trials});
 }
}
if(runSynthetic){
 for(const [key,floor] of [['05',6],['07',4],['11',4],['12',6]]) for(const lv of [8,10,12]) {
   const tests=[];
   for(const [i,season] of d.seasons.entries()) for(let n=0;n<samples;n++) tests.push(actual({season,seed:472903+i*99109+n*7919,profile:{key,floor,lv}}));
   synthetic.push({key,floor,lv,runs:tests.length,wins:tests.filter(x=>x.ok).length,questions:tests.map(x=>x.asked)});
 }
}
const sensitivity=[];
if(process.env.EQ_SENSITIVITY==='1') {
 for(const lv of [8,10,12]) for(const attackFactor of [1,.9,.8,.75,.7]) {
   const tests=[];
   for(const [i,season] of d.seasons.entries()) for(let n=0;n<samples;n++) tests.push(actual({season,seed:472903+i*99109+n*7919,profile:{key:'11',floor:4,lv,attackFactor}}));
   sensitivity.push({lv,attackFactor,runs:tests.length,wins:tests.filter(x=>x.ok).length,questions:tests.filter(x=>x.ok).map(x=>x.asked)});
 }
}
writeFileSync(process.env.EQ_RESULT??new URL('./map2-completion-progress.json',import.meta.url),
 JSON.stringify({head:'a11a490949190e4f7f91576b5c20bbbd26e80a43',fingerprint:sourceFingerprint(),samplesPerSeason:samples,order,trialValstormAttackFactor:Number(process.env.EQ_TRIAL_VALSTORM_FACTOR??1),runs,synthetic,sensitivity},null,2)+'\n');
