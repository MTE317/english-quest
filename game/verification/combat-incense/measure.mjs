// Controlled full expeditions: real recipe payment, world entry, combat, loot, rest, save settlement.
// No enemy names, skills or routes are exposed in the aggregate report.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,spec} from '../star-winrate/measure.mjs';
import {apByLevel} from '../gear-gap/earned-ap.mjs';
import {defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,continueRun,chooseWorldBounty,useIncense,combatIncenseSlots,canUseWorldBountyLure} from '../../js/dungeon.js';
import {ALCHEMY_TIERS,COMBAT_INCENSE_SLOTS} from '../../js/alchemy-v2.js';
import {brew} from '../legacy-adventure-v3/workshop.js';
import {runBattle,seedFor,emptyCost,useInterBattleItems,combinedCost} from '../difficulty-step5/replay-combat.mjs';
import {maxHp,maxMp} from '../../js/character.js';

const data=await loadLiveData();
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const trials=Number(process.env.TRIALS??3),start=Number(process.env.FIRST_STAR??1),end=Number(process.env.LAST_STAR??12);
const stages=(process.env.STAGES??'entry,ready').split(',');
const conditions=(process.env.CONDITIONS??'0,1,2,3').split(',');
const salt=Number(process.env.SALT??61225);
assert(Number.isInteger(trials)&&trials>0&&start>=1&&end<=12);
const recipe=id=>data.alchemyRecipes.find(r=>r.result===id);
const sum=(items,fn)=>items.reduce((s,x)=>s+fn(x),0);
const manaCount=m=>sum(Object.entries(m),([id,n])=>id.startsWith('mana_star_')?n:0);
const essenceCount=m=>sum(Object.entries(m),([id,n])=>id.startsWith('essence_v2_')?n:0);
const sorted=o=>Object.keys(o).sort((a,b)=>o[b]-o[a]||a.localeCompare(b));
const inc=(o,key,v)=>{o[key]=(o[key]??0)+v;};
// Choose guards from the authored candidate formations before seeing any seed.
function targets(node){
 const elements={},groups={};
 const add=(ids,scale)=>{
  for(const mid of ids){
   const skills=data.monsters.get(mid)?.skillProfile?.skills??[];
   const total=sum(skills,a=>a.weight??0)||1;
   for(const a of skills){
    const w=scale*(a.weight??0)/total;
    const n=Number.isFinite(a.targets)?a.targets:a.targets==='all'?6:1;
    if(['attack','charge'].includes(a.kind)&&a.power>0)inc(elements,a.element??'none',w*a.power*n);
    for(const ailment of a.ailments??[]){const group=data.statusEffects.get(ailment.id)?.group;if(group)inc(groups,group,w*n*ailment.rate);}
   }
  }
 };
 for(const row of data.dungeonFloors.filter(r=>r.dungeonId===node.id)){
  if(row.worldFixedEncounter){add(row.worldFixedEncounter.enemies,1);continue;}
  const f=row.worldEncounter?.formation;if(!f)continue;
  for(const [count,weight] of Object.entries(f.counts)){
   const patterns=f.patterns.filter(p=>p.count===Number(count)),den=sum(patterns,p=>p.weight)||1;
   for(const p of patterns)add(p.enemies,weight*p.weight/(100*den));
  }
 }
 const el=sorted(elements),st=sorted(groups),main=el[0]??'blunt';
 return [{id:'element_guard',target:main},st.length?{id:'status_guard',target:st[0]}:{id:'element_guard',target:el[1]??(main==='blunt'?'slash':'blunt')}];
}
function chooseNodes(star){
 const nodes=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
 const best=list=>list.sort((a,b)=>Math.abs(a.level-(star*10-2))-Math.abs(b.level-(star*10-2))||Math.abs(a.battles-4)-Math.abs(b.battles-4)||a.key.localeCompare(b.key))[0];
 const normal=best(nodes.filter(n=>!n.bossId&&Object.keys(n.fixedBattles??{}).length===0));
 const boss=best(nodes.filter(n=>n.bossId||Object.keys(n.fixedBattles??{}).length));
 if(normal&&boss)return [normal,boss];
 const first=normal??boss??best(nodes);
 return [first,best(nodes.filter(n=>n!==first))].filter(Boolean);
}
function planFor(node,condition){
 const tier=ALCHEMY_TIERS.find(t=>t.minStar<=node.rank&&node.rank<=t.maxStar), offense={id:'offense_g'+tier.grade,target:'physical'};
 const guards=targets(node).map(p=>({...p,id:p.id+'_g'+tier.grade})),gold={id:'reward_gold_g'+tier.grade},essence={id:'reward_essence_g'+tier.grade};
 if(condition==='2battle+reward')return [offense,guards[0],gold];
 if(condition==='1battle+reward+encounter')return [guards[0],gold,{id:'monster_lure_g'+tier.grade}];
 if(condition==='reward-only')return [essence,gold,{id:'monster_lure_g'+tier.grade}];
 if(condition==='powder')return [essence,gold,{id:'reward_powder_g'+tier.grade}];
 if(condition==='explore')return [guards[0],gold,{id:'search_g'+tier.grade,target:{category:'armor',kind:null}}];
 if(condition==='precise')return [guards[0],essence,{id:'search_precise_g'+tier.grade,target:{category:'armor',kind:'heavy'}}];
 if(condition==='bounty')return [guards[0],gold,{id:'bounty_lure_g'+tier.grade}].filter(p=>!p.id.startsWith('bounty_lure')||canUseWorldBountyLure(node));
 if(condition==='guard')return guards.slice(0,1);
 if(condition==='magic'||condition==='weak')return [{...offense,target:condition}];
 return [offense,...guards].slice(0,Number(condition));
}
function visit(setup,node,seed,condition){
 const game=structuredClone(setup),plan=planFor(node,condition);
 const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
 assert(stone); if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
 game.worldJourney.visited.push(node.key);
 // Controlled stock from legal materials. Each arm has the same starting G and materials;
 // actual payments and real loot are recorded, not a natural campaign claim.
 game.gold=Math.max(game.gold,Math.ceil(data.economy.get(node.rank).run_income*2));
 const tier=ALCHEMY_TIERS.find(t=>t.minStar<=node.rank&&node.rank<=t.maxStar);
 game.storage.materials['mana_star_'+tier.minStar]=20;
 game.storage.materials['essence_v2_fire_'+tier.minEssence]=20;
 game.storage.materials.enchant_powder=20;
 const startPowder=game.storage.materials.enchant_powder;
 const startG=game.gold,startMana=manaCount(game.storage.materials),startEssence=essenceCount(game.storage.materials);
 const batches=Math.ceil(node.battles/3);
 const isCombat=p=>data.items.get(p.id).alchemyV2.slot==='combat';
 for(const item of plan)for(let i=0;i<(isCombat(item)?batches:1);i++)brew(data,game,recipe(item.id));
 const spentPowder=startPowder-game.storage.materials.enchant_powder;
 const price=startG-game.gold,spentMana=startMana-manaCount(game.storage.materials),spentEssence=startEssence-essenceCount(game.storage.materials);
 const session=new GameSession({storage:new MemoryStorage()});session.startNew(game);
 startRun(data,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,
  incenseSelection:Object.fromEntries(plan.map((p,i)=>[COMBAT_INCENSE_SLOTS[i],p]))});
 const result={clears:0,battles:0,wins:0,bossWins:0,bossBattles:0,questions:0,winQuestions:0,grossG:0,price,spentMana,spentEssence,spentPowder,bountyOffers:0,used:plan.length,timeout:0,hpRemaining:0,mpRemaining:0,...emptyCost()};
 for(let step=0;session.run&&step<node.battles*5+20;step++){
  flushPendingLoot(data,session);
  const r=session.run;
  if(r.state==='cleared'){result.clears=1;returnToTown(data,session);break;}
  if(r.state==='return_point'){continueRun(session);continue;}
  if(r.state==='bounty_choice'){result.bountyOffers++;chooseWorldBounty(data,session,'skip',r.bountyEncounter.instanceId);continue;}
  if(!r.battle){
   useInterBattleItems(data,session.game,'standard',result,maxHp);
   for(const [i,p] of plan.entries())if(isCombat(p)&&!combatIncenseSlots(r)[COMBAT_INCENSE_SLOTS[i]]){
    useIncense(data,session,p.id,p.target,COMBAT_INCENSE_SLOTS[i]);result.used++;
   }
   startNextBattle(data,session);if(!session.run.battle)continue;
  }
  const b=session.run.battle;
  assert.equal(Object.keys(b.incenseBuffs??{}).length,plan.filter(isCombat).length);
  assert(Object.keys(session.run.alchemySlots).length+Object.keys(combatIncenseSlots(session.run)).length<=3);
  const boss=b.enemies.some(e=>e.boss&&!e.bounty);
  globalThis.__championMemo=true;
  let measured;
  try{measured=runBattle(data,session.game,b,seedFor(seed,r.floor),1,'standard',{maxQuestions:400});}
  finally{globalThis.__championMemo=false;}
  assert.equal(measured.questions,measured.correct);
  result.battles++;result.bossBattles+=Number(boss);result.questions+=measured.questions;
  combinedCost(result,measured);
  result.hpRemaining+=measured.hpRemainingPct??0;result.mpRemaining+=measured.mpRemainingPct??0;
  if(measured.outcome==='timeout'){result.timeout++;break;}
  if(measured.outcome==='win'){result.wins++;result.bossWins+=Number(boss);result.winQuestions+=measured.questions;}
  const settled=afterBattle(data,session);
  if(settled.loot)result.grossG+=settled.loot.gold;
 }
 result.netG=session.game.gold-startG;
 result.manaNet=manaCount(session.game.storage.materials)-startMana;
 result.essenceNet=essenceCount(session.game.storage.materials)-startEssence;
 result.powderNet=(session.game.storage.materials.enchant_powder??0)-startPowder;
 result.endingHp=sum(session.game.party,m=>m.hp)/sum(session.game.party,m=>maxHp(data,m));
 return result;
}
for(let star=start;star<=end;star++){
 for(const stage of stages){
  const ready=stage==='ready',lv=ready?star*10:Math.max(3,star*10-2);
  const p={star,lv,ap:apByLevel[Math.min(lv,70)],stage:ready?2:1,offset:0,rarities:ready?[[1,50],[2,50]]:[[0,100]],enh:ready?[3,5]:[0],useful:ready?.5:0};
  const {game}=fixture(data,p,{supplies:'starter-budget'});
  const nodes=chooseNodes(star);
  for(const condition of conditions){
   const results=[];
   for(const node of nodes)for(let i=0;i<trials;i++)results.push(visit(game,node,seedFor('incense',salt,star,stage,node.key,i),condition));
   const sums={};for(const k of ['clears','battles','wins','bossWins','bossBattles','questions','winQuestions','grossG','price','netG','spentMana','spentEssence','spentPowder','manaNet','essenceNet','powderNet','bountyOffers','used','timeout','hpRemaining','mpRemaining','hpSpent','mpSpent','itemsUsed','knockouts','incapacitations'])sums[k]=sum(results,r=>r[k]);
   console.log(JSON.stringify({star,stage,condition,routes:results.length,...sums}));
  }
 }
}
