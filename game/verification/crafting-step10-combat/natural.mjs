// Actual earned new-save campaign on the staged creation profile.
// All gear/stone instances are issued by createNewGame or genuine town craft,
// all drops by actual expeditions. No injected stock, G, XP, AP or unlocks.
import assert from 'node:assert/strict';
import {appendFileSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {discoveryCandidates} from '../../js/world-discovery.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {gearDef,canEquip,equipFromStorage,maxHp,maxMp} from '../../js/character.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill} from '../../js/growth.js';
import {visibleEquipmentRecipes,defaultEquipmentChoice,quoteEquipmentCraft,executeEquipmentCraft,setEquipmentCraftTarget} from '../../js/crafting-recipes-v1.js';
import {magicStoneContext,quoteTownMagicStoneCraft,executeTownMagicStoneCommand} from '../../js/magic-stone-town.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {readMagicStoneState,equippedMagicStones} from '../../js/magic-stone-state.js';
import {magicStoneRecipeUnlockStar,magicStoneReturnedStar} from '../../js/magic-stone-unlocks.js';
import {sellGear} from '../../js/town.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {profileSelection,purchaseProfile,carryStart,carryRemaining,carryAudit} from '../star13-readiness/carry-profiles.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {getPolicy,retryPenalty,retreatReason} from '../step2-simulation/policy.mjs';
const d=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true});
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const runnerHash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const out=process.env.OUT;assert(out,'OUT required');const checkpoint=process.env.CHECKPOINT??out+'.checkpoint.json';
const conf={seed:+(process.env.SEED??20270102),accuracy:+(process.env.ACCURACY??.8),profile:process.env.PROFILE??'standard',craftPreference:process.env.PREFERENCE??'gear',maxQuestions:+(process.env.BATTLE_LIMIT??400)};
assert(['gear','stone'].includes(conf.craftPreference));const p=getPolicy(conf.profile);
const limit=+(process.env.TRIPS??80),maxWall=+(process.env.MAX_WALL_MS??0);assert(Number.isSafeInteger(limit)&&limit>0&&Number.isSafeInteger(maxWall)&&maxWall>=0);const startedAt=Date.now();
const slotOrder=['weapon','body','head','arm','offhand','cloak','accessory1','accessory2'];
const session=new GameSession({storage:new MemoryStorage(),now:()=>1700000000000});
let trip=0,visits={},losses={},last={},lastProgress=0,progress=0,zeroXpStreak=0,lastMovement=0,movement=0,stopReason='trip_cap';
if(existsSync(checkpoint)){
 const saved=JSON.parse(readFileSync(checkpoint));assert.equal(saved.sha,sha);assert.equal(saved.runnerHash,runnerHash);assert.deepEqual(saved.conf,conf);
 assert(session.startNew(saved.game));({trip,visits,losses,last,lastProgress,progress}=saved);zeroXpStreak=saved.zeroXpStreak??0;lastMovement=saved.lastMovement??trip;movement=saved.movement??0;
 const observed=(existsSync(out)?readFileSync(out,'utf8').split('\n').filter(Boolean):[]);assert.equal(observed.length,trip,'checkpoint/log mismatch');
}else{assert(!existsSync(out));assert(session.startNew(createNewGame(d,defaultPartySpecs(d))));}
const prefs={warrior:['attack','self_buff','passive'],knight:['ally_buff','party_buff','attack','passive'],thief:['attack','status','debuff','passive'],white_mage:['heal','heal_all','cure','cure_all','revive','passive'],bard:['party_buff','ally_buff','cure','attack','passive'],black_mage:['attack','passive','debuff']};
function train(m){const pref=prefs[m.job]??['attack','heal','passive'];const priority=s=>s.isFinal?100:(pref.includes(s.kind)?pref.indexOf(s.kind)*5:30)+Math.min(4,s.stage??0);const skills=jobSkills(d,m.job,m).sort((a,b)=>priority(a)-priority(b)||a.apToLearn-b.apToLearn||a.id.localeCompare(b.id));
 for(let n=0;n<500;n++){const learn=skills.find(s=>!learnBlock(d,m,s));if(learn){learnAndEquipSkill(d,m,learn.id);continue;}const up=skills.find(s=>!upgradeSkillBlock(d,m,s));if(up){upgradeSkill(d,m,up.id);continue;}break;}}
const rank=x=>x?gearDef(d,x).star:0;
const mean=values=>values.reduce((s,n)=>s+n,0)/values.length;
const mat=()=>({...session.game.storage.materials});
const prefKinds=Object.fromEntries(session.game.party.map(m=>[m.job,gearDef(d,m.equip.weapon).kind]));
const summary=g=>({gold:g.gold,lv:g.party.map(m=>m.lv),ap:g.party.map(m=>m.ap),weapon:g.party.map(m=>rank(m.equip.weapon)),slotStars:g.party.map(m=>Object.fromEntries(slotOrder.map(s=>[s,rank(m.equip[s])] ))),slots:g.party.map(m=>slotOrder.filter(s=>m.equip[s]).length),craftStar:magicStoneReturnedStar(d,g),inventoryGear:g.storage.gear.length,materials:{...g.storage.materials},stoneInstances:readMagicStoneState(g).instances.length,stoneEquipped:readMagicStoneState(g).instances.filter(x=>x.ownerMemberId).length,known:g.worldJourney.seen.length,cleared:Object.keys(g.cleared??{}).filter(id=>g.cleared[id]>0).length,regions:g.worldJourney.stones.length,highestClear:Math.max(0,...d.worldRoutes.nodes.filter(n=>g.cleared?.[n.id]>0).map(n=>n.rank))});
const sumObj=(a,k,v)=>a[k]=(a[k]??0)+v;
function allowedModel(m,slot,model){
 if(slot==='weapon')return model.slot==='weapon'&&model.subtype===prefKinds[m.job];
 if(slot==='offhand')return model.slot==='shield';
 if(slot.startsWith('accessory'))return model.category==='accessory';
 return model.slot===slot;
}
function matches(m,slot,row){return allowedModel(m,slot,d.fixedEquipmentCatalog.get(row.id));}
function candidate(m,slot,row){if(!matches(m,slot,row)||rank(row)<=rank(m.equip[slot]))return false;return canEquip(d,m,slot,row).ok;}
function upgradeGear(){
 let crafted=[],equipped=0,gold=0,payments={};
 session.transactTown(g=>{
  // Reuse genuinely owned, lawful equipment before crafting. Preserve main weapon
  // family; avoid silently disabling learned attacks and equipped stones.
  for(const slot of slotOrder)for(const m of [...g.party].sort((a,b)=>rank(a.equip[slot])-rank(b.equip[slot]))){
   const owned=g.storage.gear.filter(x=>candidate(m,slot,x)).sort((a,b)=>rank(b)-rank(a)||a.uid-b.uid)[0];
   if(owned){equipFromStorage(d,g,m,slot,owned.uid);equipped++;}
  }
  const recipes=visibleEquipmentRecipes(d,g);
  const budgetReserve=Math.max(700,Math.floor(g.gold*.25));
  for(const slot of slotOrder)for(const m of [...g.party].sort((a,b)=>rank(a.equip[slot])-rank(b.equip[slot]))){
   if(crafted.length>=6)break;
   const old=m.equip[slot],oldModel=old?d.fixedEquipmentCatalog.get(old.id):null;
   // A preview instance is minted only against an isolated temporary counter,
   // never inserted into real game state. The actual mint uses craft transaction.
   const options=recipes.filter(r=>r.star>rank(old)&&r.model.requiredLevel<=m.lv&&allowedModel(m,slot,r.model))
      .sort((a,b)=>b.star-a.star||(b.model.series===oldModel?.series?1:0)-(a.model.series===oldModel?.series?1:0)||a.model.fixed.weight-b.model.fixed.weight||a.id.localeCompare(b.id));
   for(const r of options){
    const probe=makeFixedEquipmentGear(d.fixedEquipmentCatalog,{nextUid:g.nextUid},r.id);
    if(!canEquip(d,m,slot,probe).ok)continue;
    const choice=defaultEquipmentChoice(d,g,r.id);if(!choice)continue;
    const q=quoteEquipmentCraft(d,g,choice);if(!q.affordable||g.gold-q.gold<budgetReserve)continue;
    const result=executeEquipmentCraft(d,g,choice,q.token);assert.equal(result.gear.length,1);
    equipFromStorage(d,g,m,slot,result.gear[0].uid);equipped++;gold+=q.gold;
    for(const [id,n] of Object.entries(q.payments))sumObj(payments,id,n);
    crafted.push({id:r.id,star:r.star,member:m.id,slot,route:r.routes.find(x=>x.id===choice.routeId)?.type,gold:q.gold});
    break;
   }
  }
  // Protect one actual wanted craft via the same public reservation; do not
  // fabricate material deficits or lock manual crafting.
  const weakest=[...g.party].sort((a,b)=>rank(a.equip.weapon)-rank(b.equip.weapon))[0];
  const target=recipes.filter(r=>r.star>rank(weakest.equip.weapon)&&r.model.requiredLevel<=weakest.lv&&allowedModel(weakest,'weapon',r.model)).sort((a,b)=>b.star-a.star)[0];
  setEquipmentCraftTarget(d,g,target?defaultEquipmentChoice(d,g,target.id):null);
 });
 return {crafted,equipped,gold,payments};
}
function craftStone(){
 const g=session.game,ctx=magicStoneContext(d,g),catalog=magicStoneCatalog;
 const member=g.party.find(m=>!equippedMagicStones(g,m.id).length);if(!member)return null;
 const effects=member.job==='white_mage'?['support_heal','support_mp']:member.job==='black_mage'?['atk_magic','support_mp']:['atk_weapon_skill','atk_normal'];
 const candidates=catalog.listItems().filter(x=>x.group==='all'&&x.cost===1&&effects.some(e=>x.itemId.includes('_'+e+'_'))&&ctx.recipes.get(x.itemId)&&magicStoneRecipeUnlockStar(ctx.recipes.get(x.itemId))<=ctx.star);
 for(const item of candidates)for(let recipeIndex=0;recipeIndex<ctx.recipes.get(item.itemId).options.length;recipeIndex++){
  const q=quoteTownMagicStoneCraft(session,d,{itemId:item.itemId,recipeIndex,qty:1});
  if(!q.affordable||g.gold-q.gold<Math.max(1500,g.gold*.55))continue;
  const n=readMagicStoneState(g).revision;
  executeTownMagicStoneCommand(session,d,{type:'craft',itemId:item.itemId,recipeIndex,qty:1,requestId:'step10-crafted-'+n,expectedRevision:n,quoteToken:q.quoteToken});
  const created=readMagicStoneState(session.game).instances.find(x=>x.itemId===item.itemId&&x.ownerMemberId===null);assert(created);
  executeTownMagicStoneCommand(session,d,{type:'equip',uid:created.uid,memberId:member.id,slotIndex:0,requestId:'step10-equipped-'+n,expectedRevision:n+1});
  return {id:item.itemId,gold:q.gold,member:member.id};
 }
 return null;
}
function selectSite(g){
 const a=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node})));
 assert(a.length);
 const avg=mean(g.party.map(m=>m.lv)), maxClear=summary(g).highestClear, weak=g.party.map(m=>rank(m.equip.weapon)).sort((a,b)=>a-b)[1];
 const cap=Math.max(1,Math.min(12,maxClear+1,Math.floor((avg+4)/10)+1,weak+1));
 const eligible=a.filter(x=>x.node.rank<=cap);
 const choices=eligible.length?eligible:a;
 const scored=choices.map(x=>{
  const n=x.node,cleared=g.cleared?.[n.id]>0,boss=!!Object.keys(n.fixedBattles??{}).length;
  const paths=discoveryCandidates(d,g,n,{bossDefeated:true}).filter(x=>x.conditions),frontier=paths.some(x=>x.kind==='main'||x.kind==='region'),side=paths.some(x=>x.kind==='sub');
  const risk=Math.max(0,n.level-avg-(boss?0:2));
  const points=n.rank*100+(frontier?70:0)+(side?15:0)+(cleared?0:30)-risk*(boss?20:12)-retryPenalty(losses[n.id]??0,last[n.id]??trip,trip,p)-(last[n.id]===trip-1?20:0);
  return {...x,points};
 });
 scored.sort((a,b)=>b.points-a.points||a.node.id.localeCompare(b.node.id));
 // Conservative prevention of zero-XP easy-site farming: after prolonged
 // no progress prefer any reachable within-level frontier, not forced unlock.
 const frontier=trip-lastProgress>=12?scored.filter(x=>x.node.level<=avg+5&&x.node.rank>=Math.max(1,maxClear)&&!(g.cleared?.[x.node.id]>0)):[];return frontier[0]??scored[0];
}
function selectEffects(g,node){
 const ctx=adventureContextV4(d,g,node.id),want=[];
 if(ctx.hasDiscovery)want.push({key:'discovery'});
 if(g.cleared?.[node.id]>0)want.push({key:'loot_search'});
 let chosen=[],quote=quoteAdventureEffectsV4(g,ctx,[]);
 for(const e of want){try{const q=quoteAdventureEffectsV4(g,ctx,[...chosen,e]);if(q.gold<=g.gold*.1){chosen.push(e);quote=q;}}catch(err){if(!/不足|ありません|必要|不正/.test(err.message))throw err;}}
 return {chosen,quote};
}
function finiteAssets(g){assert(Number.isSafeInteger(g.gold)&&g.gold>=0);assert(g.party.length===6);for(const [id,n] of Object.entries(g.storage.materials))assert(Number.isSafeInteger(n)&&n>0&&d.materials.has(id));for(const m of g.party)assert(Number.isSafeInteger(m.ap)&&m.ap>=0);}
for(;trip<limit;){
 if(maxWall&&Date.now()-startedAt>=maxWall){stopReason='wall_budget_checkpoint';break;}
 const before=summary(session.game);
 session.transactTown(g=>g.party.forEach(train));
 const apSpent=before.ap.reduce((s,n)=>s+n,0)-session.game.party.reduce((s,m)=>s+m.ap,0);
 let stone=null;if(conf.craftPreference==='stone')stone=craftStone();
 const upgrades=upgradeGear();if(!stone&&conf.craftPreference==='gear')stone=craftStone();
 const {node,stone:where}=selectSite(session.game);
 let saleGold=0,shop=null;
 session.transactTown(g=>{
  // Sell only old copies no longer useful in any member's same slot.
  for(const item of [...g.storage.gear]){const m=d.fixedEquipmentCatalog.get(item.id);if(m?.bossUnique||item.locked||item.protected)continue;const useful=g.party.some(c=>slotOrder.some(slot=>candidate(c,slot,item)));if(!useful){const old=g.gold;sellGear(d,g,item.uid);saleGold+=g.gold-old;}}
  const target=profileSelection(d,g,node.rank,'standard');
  const budget=Math.max(0,Math.min(Math.floor(g.gold*.3),g.gold-(d.worldRoutes.expeditionFee??0)));
  shop=purchaseProfile(d,g,target,budget);
  recoverTownParty(d,g);
 });
 const {chosen,quote}=selectEffects(session.game,node);
 const prep=summary(session.game),seed=seedFor('craft-step10-natural',conf.seed,trip,node.id);
 startRun(d,session,{dungeonId:node.id,worldStoneId:where,stoneId:'00',seed,quizState:{},adventureSelection:chosen,adventureQuote:quote,itemCarrySelection:shop.selection});
 const carry=carryStart(d,session,shop.selection);
 let questions=0,correct=0,battles=0,wins=0,rounds=0,ko=0,xp=0,ap=0,outcome='unresolved',battleRows=[],used={},remaining=carryRemaining(d,session),draws={};
 for(let ticks=0;session.run&&ticks<400;ticks++){
  const run=session.run;
  if(run.state==='cleared'){returnToTown(d,session);outcome='clear';break;}
  if(run.state==='bounty_choice'){chooseWorldBounty(d,session,'skip',run.bountyEncounter.instanceId);continue;}
  if(run.state==='return_point'){continueRun(session);continue;}
  if(run.state==='loot'||run.pendingLoot?.length){flushPendingLoot(d,session);continue;}
  assert.equal(run.state,'ready');
  if(!run.battle&&battles){
   const items={...session.game.items};autoRecover(d,session.game,{useItems:true,maxSteps:60});
   for(const [id,n] of Object.entries(items))if(n>(session.game.items[id]??0))sumObj(used,id,n-(session.game.items[id]??0));
   remaining=carryRemaining(d,session);
   const party=session.game.party, reason=retreatReason(p,{canReturn:returnItems(d,session.game,run).includes('return_feather'),alive:party.filter(m=>m.hp>0).length,hpRatio:party.reduce((a,m)=>a+Math.max(0,m.hp),0)/party.reduce((a,m)=>a+maxHp(d,m),0),mpRatio:party.reduce((a,m)=>a+Math.max(0,m.mp),0)/party.reduce((a,m)=>a+maxMp(d,m),0),hasLoot:Object.keys(run.backpack.materials??{}).length>0,isBoss:false});
   if(reason){sumObj(used,'return_feather',1);remaining={...remaining};if(--remaining.return_feather===0)delete remaining.return_feather;returnToTown(d,session,'return_feather');outcome='retreat';break;}
  }
  if(!run.battle)startNextBattle(d,session);
  if(session.run.state==='bounty_choice')continue;
  const b=session.run.battle,bd=worldDataForRun(d,session.run),battleSeed=seedFor(seed,battles);
  globalThis.__championMemo=!!globalThis.__championObservationHook;let r;
  try{r=runBattle(bd,session.game,b,battleSeed,conf.accuracy,conf.profile,{maxQuestions:conf.maxQuestions});}finally{globalThis.__championMemo=false;}
  battles++;questions+=r.questions;correct+=r.correct;rounds+=r.rounds;ko+=r.knockouts;
  battleRows.push({outcome:r.outcome,questions:r.questions,rounds:r.rounds,hpSpent:r.hpSpent,mpSpent:r.mpSpent,knockouts:r.knockouts});
  for(const [id,n] of Object.entries(r.itemCounts))sumObj(used,id,n);
  remaining=carryRemaining(d,session);
  if(r.outcome==='timeout'){outcome='timeout';break;}
  assert(session.save(),'battle state save failed');const settled=afterBattle(d,session);
  for(const a of settled.growth??[]){xp+=a.xp??0;ap+=a.ap??0;}
  assert.equal(settled.loot?.gear?.length??0,0,'direct equipment leak');
  for(const a of settled.loot?.materials??[])sumObj(draws,a.id,a.count);
  if(r.outcome!=='win'){outcome=r.outcome;break;}wins++;
 }
 assert(['clear','retreat','loss','timeout'].includes(outcome),outcome);
 const carryResult=carryAudit(d,carry,remaining,used);
 const after=summary(session.game);
 finiteAssets(session.game);
 trip++;visits[node.id]=(visits[node.id]??0)+1;last[node.id]=trip;if(outcome==='loss')losses[node.id]=(losses[node.id]??0)+1;
 const now=after.known+after.regions+after.highestClear;if(now>progress){progress=now;lastProgress=trip;}
 zeroXpStreak=xp===0?zeroXpStreak+1:0;
 const moved=after.lv.reduce((s,n)=>s+n,0)+after.slotStars.reduce((s,m)=>s+Object.values(m).reduce((n,v)=>n+v,0),0)+after.known+after.regions+after.craftStar+after.highestClear;
 if(moved>movement){movement=moved;lastMovement=trip;}
 const row={sha,runnerHash,conf,trip,site:node.id,star:node.rank,visit:visits[node.id],seed,outcome,battles,wins,questions,correct,rounds,ko,xp,ap,apSpent,before,prep,after,upgrades,stone,saleGold,shopCost:shop.cost,chosen,paid:quote.materials,draws,carry:carryResult,battleRows};
 appendFileSync(out,JSON.stringify(row)+'\n');
 console.error('trip',trip,'star',node.rank,outcome,'Lv',after.lv[0],'G',after.gold,'craft',upgrades.crafted.length);
 if(session.run){stopReason='battle_timeout';break;} // preserve timeout evidence; cannot pretend cleared.
 const temp=checkpoint+'.tmp';writeFileSync(temp,JSON.stringify({sha,runnerHash,conf,trip,visits,losses,last,lastProgress,progress,lastMovement,movement,zeroXpStreak,game:session.game}));renameSync(temp,checkpoint);
 if(session.game.cleared?.map20_void_core){stopReason='main_final_clear';break;}
 if(after.gold<(d.worldRoutes.expeditionFee??0)){stopReason='unaffordable_departure';break;}
 if(trip-lastMovement>=100&&zeroXpStreak>=50){stopReason='100_trips_no_progress_50_zero_xp';break;}
}

writeFileSync(out+'.status.json',JSON.stringify({sha,runnerHash,conf,trip,limit,maxWall,stopReason,zeroXpStreak,lastMovement,highestClear:summary(session.game).highestClear,mainFinalCleared:Boolean(session.game.cleared?.map20_void_core),resumable:!session.run},null,2)+'\n');
console.error('Campaign end',stopReason,trip);
