// Sequential live-game economic campaign; no money, equipment, XP, AP or materials injected.
// Geographic access and arena job rights are controlled prerequisites, not simulated victories.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { worldDataForRun } from '../../js/world-journey.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';
import { startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,continueRun,chooseWorldBounty } from '../../js/dungeon.js';
import { nextTurn,prepareQuizAction,setPending,resolvePending } from '../../js/battle.js';
import { chooseAction, rngFor } from '../../../sim/balance.mjs';
import { jobSkills,learnBlock,learnAndEquipSkill,changeJobAndRecommend,jobChangeFee } from '../../js/growth.js';
import { equipRecommended,equipmentRequiredLevel,maxHp } from '../../js/character.js';
import { availableStones } from '../../js/workshop-materials.js';
import { enhanceQuote,enhance,dismantle,canBrew,brew } from '../legacy-adventure-v3/workshop.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { buyItem,itemShopStock,sellGear } from '../../js/town.js';
import { JOB_ARENA_TIERS,grantArenaJobs } from '../../js/arena-jobs.js';
import { jobMaterials } from '../../js/job-materials.js';
import { ALCHEMY_TIERS } from '../../js/alchemy-v2.js';
import { fixture,spec } from '../star-winrate/measure.mjs';
import { apByLevel } from '../gear-gap/earned-ap.mjs';
import { useInterBattleItems,emptyCost } from '../difficulty-step5/replay-combat.mjs';
const data=await loadLiveData();
const seed=Number(process.env.SEED??317), maxRuns=Number(process.env.MAX_RUNS??65);
const end=Number(process.env.LAST_STAR??12),checkpoint=process.env.CHECKPOINT==='1';
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const game=createNewGame(data,defaultPartySpecs(data));
const session=new GameSession({storage:new MemoryStorage()});
assert(session.startNew(game));
const total=(m,p)=>Object.entries(m).filter(([id])=>p.test(id)).reduce((s,[,n])=>s+n,0);
const stock=g=>({gold:g.gold,mana:total(g.storage.materials,/^mana_star_/),essence:total(g.storage.materials,/^essence_v2_/),stone:total(g.storage.materials,/^enhancement_stone_star_/),powder:g.storage.materials.enchant_powder??0});
const add=(a,b)=>{for(const k of Object.keys(b))a[k]=(a[k]??0)+b[k];};
const subtract=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k]-b[k]]));
const minLv=g=>Math.min(...g.party.map(m=>m.lv));
const jobPlans=[['paladin','elementalist'],['ninja','strategist'],['onmyoji','beastmaster'],['druid','astrologer'],['hero','saint']];
const jobMembers=[[1,5],[2,4],[5,0],[3,4],[0,3]];
const jobAttempts=new Set();
const available=(star)=>data.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending);
const ordinary=n=>!n.bossId&&Object.keys(n.fixedBattles??{}).length===0;
function route(star,g,i,failed){
 const nodes=available(star);
 const normal=nodes.filter(ordinary).sort((a,b)=>a.level-b.level||a.battles-b.battles);
 const short=normal.filter(n=>n.battles<=4);
 const low=(short.length?short:normal).filter(n=>n.level<=minLv(g)+2).sort((a,b)=>b.level-a.level||a.battles-b.battles);
 const pool=low.length?low:short.length?short:normal.length?normal:nodes.slice().sort((a,b)=>a.level-b.level);
 const bosses=nodes.filter(n=>!ordinary(n)&&n.level<=minLv(g)+2).sort((a,b)=>a.level-b.level||a.battles-b.battles);
 if(i%5===4&&!failed&&bosses.length)return bosses[Math.floor(i/5)%bosses.length];
 return pool[Math.min(pool.length-1, Math.max(0,failed?0:Math.floor(i/3)%Math.min(pool.length,3)))];
}
function town(row,star,i) {
 session.transactTown(g=>{
  const before=stock(g);
  for(const m of g.party) {
   for(const s of jobSkills(data,m.job,m))if(!learnBlock(data,m,s))learnAndEquipSkill(data,m,s.id);
   equipRecommended(data,g,m);
  }
  let n=0;
  for(const gear of [...g.storage.gear]){
   const def=data.equipment.get(gear.id);
   if(gear.economyFixture){g.storage.gear.splice(g.storage.gear.indexOf(gear),1);continue;}
   if(gear.locked||!def||def.star>star||!g.party.some(m=>m.lv>=equipmentRequiredLevel(def,data)))continue;
   // keep a small pool of alternate weapons for future transfers; no additional inventory
   if(def.slot==='weapon'&&g.storage.gear.filter(x=>data.equipment.get(x.id)?.slot==='weapon').length<=8)continue;
   if(n++%4===0) { const old=g.gold;sellGear(data,g,gear.uid);row.saleG+=g.gold-old; }
   else dismantle(data,g,gear);
  }
  add(row.salvage,subtract(stock(g),before));
  // First-visit change with real payments; go back to the initial role after testing
  // to keep the combat policy/skill progression comparable between arms.
  for(const [rank,plans] of jobPlans.entries()){
   const tier=JOB_ARENA_TIERS[rank];
   if(minLv(g)<tier.recommendedLevel||star<rank+1)continue;
   if(!g.jobArenaClears?.[tier.id])grantArenaJobs(data,g,tier.id);
   for(const [j,job] of plans.entries()) {
    if(jobAttempts.has(job))continue;
    const index=jobMembers[rank][j],m=g.party[index],initial=m.job;
    const ready=jobMaterials(data,g,m,job);
    const essence=ready?.essences.filter(x=>x.enough).sort((a,b)=>b.owned-a.owned)[0];
    const mana=ready?.mana.find(x=>x.enough);
    row.jobOffers++;
    if(!essence||!mana||g.gold<jobChangeFee(data,m,job)){row.jobBlocked++;continue;}
    const pre=stock(g);
    changeJobAndRecommend(data,g,index,job,{manaId:mana.id,essenceId:essence.id});
    changeJobAndRecommend(data,g,index,initial);
    add(row.jobs,subtract(pre,stock(g)));
    row.jobChanges++;jobAttempts.add(job);
   }
  }
  // Equip and strengthen the current tier only, weapon +3 then armor +2,
  // then weapons to +5 if materials allow. Keep a recovery/consumable reserve.
  const gear=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))
    .filter(x=>data.equipment.get(x.id)?.star===star)
    .sort((a,b)=>{const p=x=>data.equipment.get(x.id)?.slot==='weapon'?(x.enh<3?0:2):1;return p(a)-p(b)||a.enh-b.enh;});
  for(const x of gear){
   const def=data.equipment.get(x.id),target=def.slot==='weapon'?5:2;
   if(x.enh>=target)continue;
   const q=enhanceQuote(data,g,x);
   if(!q?.unlocked)continue;
   if(g.gold<q.price+500){row.blockGold++;continue;}
   if(availableStones(g,q.stone)<q.stone.count){row.blockStone++;continue;}
   if(q.mana?.missing){row.blockMana++;continue;}
   const pre=stock(g);enhance(data,g,x,rngFor(seed+i+star*1000));add(row.enhance,subtract(pre,stock(g)));row.upgrades++;
  }
  const pre=stock(g);
  const shop=itemShopStock(data,g);
  for(const type of ['heal_hp','heal_hp_pct','heal_mp','heal_mp_pct','revive_pct']){
   const opts=shop.filter(x=>x.item.effect===type&&x.price<=g.gold/8).sort((a,b)=>b.item.value-a.item.value);
   if(!opts.length)continue;
   const item=opts[0].item,desired=type==='revive_pct'?2:4;
   if((g.items[item.id]??0)<desired&&g.gold>2000)buyItem(data,g,item.id,desired-(g.items[item.id]??0));
  }
  add(row.shop,subtract(pre,stock(g)));
  recoverTownParty(data,g);
 });
}
globalThis.__championMemo=true;
for(let star=1;star<=end;star++){
 if(checkpoint) {
  // Level/AP/equipment checkpoints isolate the economy from the many-hour XP grind.
  // Only the combat loadout is supplied; all G, supplies, loot and crafted/earned gear are carried.
  const lv=star*10,p={star,lv,ap:apByLevel[Math.min(70,lv)],stage:2,offset:0,rarities:[[0,60],[1,40]],enh:[0],useful:.25};
  const ref=fixture(data,p,{supplies:'starter-budget'}).game;
  session.transactTown(g=>{
   for(const [i,m] of g.party.entries()){
    for(const old of Object.values(m.equip).filter(Boolean))if(!old.economyFixture)g.storage.gear.push(old);
    const next=ref.party[i];
    for(const gear of Object.values(next.equip).filter(Boolean)){gear.uid=g.nextUid++;gear.economyFixture=true;}
    g.party[i]={...next,visitedJobs:[...new Set([...m.visitedJobs,...next.visitedJobs])]};
   }
   recoverTownParty(data,g);
  });
 }
 const row={star,seed,checkpoint,version:data.worldEconomyVersion??0,start:stock(session.game),startLevel:minLv(session.game),runs:0,battles:0,wins:0,wipes:0,clears:0,questions:0,upgrades:0,blockGold:0,blockStone:0,blockMana:0,jobOffers:0,jobBlocked:0,jobChanges:0,brewCount:0,brewBlocked:0,brewByFamily:{},saleG:0,gross:0,bounties:0,loot:{},salvage:{},enhance:{},alchemy:{},jobs:{},shop:{},routeCounts:{},itemsUsed:0};
 const target=star===12?120:star*10;
 let failed=false,stagnation=0;
 // Minimum three runs per stage, then progress to the next required equipment level.
 for(let i=0;i<maxRuns&&(checkpoint||i<3||minLv(session.game)<target||row.clears===0);i++){
  let g=session.game;const node=route(star,g,i,failed);
  if(!node)throw Error('no route '+star);
  const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
  if(!g.worldJourney.stones.includes(stone.id))g.worldJourney.stones.push(stone.id);
  if(!g.worldJourney.visited.includes(node.key))g.worldJourney.visited.push(node.key);
  town(row,star,i);g=session.game;
  const tier=ALCHEMY_TIERS.find(t=>t.minStar<=star&&star<=t.maxStar);
  const families=['reward_gold','reward_essence','offense','reward_powder','search','monster_lure','search_precise','element_guard','status_guard','bounty_lure'];
  const family=families[i%families.length],id=family+'_g'+tier.grade;
  const r=data.alchemyRecipes.find(x=>x.result===id);
  let selection;
  if(r&&i%3!==1&&(!['bounty_lure','monster_lure'].includes(family)||node.bounties?.length)&&canBrew(data,g,r)){
   const pre=stock(g);session.transactTown(x=>brew(data,x,r));add(row.alchemy,subtract(pre,stock(session.game)));row.brewCount++;row.brewByFamily[family]=(row.brewByFamily[family]??0)+1;
   const target= family==='offense'?'physical':family==='element_guard'?'blunt':family==='status_guard'?'継続ダメージ':family==='search'?{category:'armor',kind:null}:family==='search_precise'?{category:'armor',kind:'heavy'}:undefined;
   selection={combat:{id,target}};
  }else if(r&&i%3!==1)row.brewBlocked++;
  const before=stock(session.game),visitCost=emptyCost();
  const priorXp=session.game.party.map(m=>m.xp??m.exp??m.lv).join(':');
  startRun(data,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed:seed+star*100000+i*1009,quizState:{},incenseSelection:selection});
  row.runs++;row.routeCounts[node.id]=(row.routeCounts[node.id]??0)+1;
  failed=false;
  while(session.run){
   flushPendingLoot(data,session);
   const run=session.run;
   if(run.state==='cleared'){row.clears++;returnToTown(data,session);break;}
   if(run.state==='return_point'){continueRun(session);continue;}
   if(run.state==='bounty_choice'){
    // Only undertake optional bounty after sufficient level and a healthy party.
    const challenge=minLv(session.game)>=node.level+3&&session.game.party.every(m=>m.hp>maxHp(data,m)*.7);
    chooseWorldBounty(data,session,challenge?'challenge':'skip',run.bountyEncounter.instanceId);
    row.bounties+=Number(challenge);continue;
   }
   if(!run.battle){
    useInterBattleItems(data,session.game,'standard',visitCost,maxHp);
    startNextBattle(data,session);if(!session.run.battle)continue;
   }
   const b=session.run.battle,world=worldDataForRun(data,session.run);let steps=0;
   while(nextTurn(world,session.game,b)){
    if(steps++>=450)throw Error('battle timeout '+star+' '+node.id);
    const a=chooseAction(world,session.game,b,undefined,{supportAware:true});
    if(!prepareQuizAction(world,session.game,b))continue;
    setPending(b,a,{wordId:'simulation'});resolvePending(world,session.game,b,true);row.questions++;
   }
   const result=afterBattle(data,session);
   row.battles++;
   if(result.result==='win'){row.wins++;row.gross+=result.loot?.gold??0;}
   else {row.wipes++;failed=true;}
  }
  row.itemsUsed+=visitCost.itemsUsed;add(row.loot,subtract(stock(session.game),before));
  stagnation=priorXp===session.game.party.map(m=>m.xp??m.exp??m.lv).join(':')?stagnation+1:0;
  if(i>=5&&row.clears>=3&&stagnation>=3&&star<7)break;
  if(i%5===4)console.error(JSON.stringify({star,i:i+1,level:minLv(session.game),wins:row.wins,wipes:row.wipes,G:session.game.gold,upgrades:row.upgrades}));
 }
 town(row,star,row.runs);
 row.level=minLv(session.game);row.end=stock(session.game);row.advanced=row.level>=target;
 for(const k of Object.keys(row.start)){
  const expected=row.start[k]+(row.loot[k]??0)+(row.salvage[k]??0)
    -['enhance','alchemy','jobs','shop'].reduce((sum,kind)=>sum+(row[kind][k]??0),0);
  assert.equal(row.end[k],expected,'ledger '+star+' '+k);
 }
 row.equipmentStars=session.game.party.map(m=>data.equipment.get(m.equip.weapon?.id)?.star??0);
 console.log(JSON.stringify(row));
 if(row.clears===0) {console.error('Cannot clear star '+star);if(!checkpoint)break;}
}
