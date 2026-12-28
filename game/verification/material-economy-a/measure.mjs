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
import { ADVENTURE_DESIGN_V4 } from '../../js/adventure-design-v4-data.js';
import { jewelPayment } from '../../js/material-economy-a.js';
import { adventureContextV4, quoteAdventureEffectsV4, ADVENTURE_SLOTS_V4 } from '../../js/adventure-effects-v4.js';
import { updateAdventureCombatV4 } from '../../js/dungeon.js';
import {runBattle,seedFor,emptyCost,useInterBattleItems,combinedCost} from '../difficulty-step5/replay-combat.mjs';
import {maxHp,maxMp} from '../../js/character.js';

const data=await loadLiveData();
spec.jobs=defaultPartySpecs(data).map(m=>m.job);
const trials=Number(process.env.TRIALS??3),start=Number(process.env.FIRST_STAR??1),end=Number(process.env.LAST_STAR??12);
const stages=(process.env.STAGES??'ready').split(',');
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
 const guards=targets(node).map(p=>({key:p.id,target:p.target})).filter(p=>p.key!=='status_guard'||Object.hasOwn(ADVENTURE_DESIGN_V4.statusGroups,p.target)).filter(p=>p.key!=='element_guard'||Object.hasOwn(ADVENTURE_DESIGN_V4.otherEffects.element_guard,p.target));
 if(guards.length<2)guards.push({key:'status_guard',target:'limit'});
 return [{key:'offense',target:'physical'},...guards].slice(0,Number(condition));
}
function countMaterials(stock,prefix){return Object.entries(stock).reduce((s,[id,n])=>s+(id.startsWith(prefix)?n:0),0);}
function visit(setup,node,seed,condition){
 const game=structuredClone(setup),plan=planFor(node,condition);
 const stone=data.worldRoutes.stones.find(s=>s.region===(node.region??1));
 if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
 game.worldJourney.visited.push(node.key);if(!game.worldJourney.seen.includes(node.key))game.worldJourney.seen.push(node.key);
 game.gold=Math.max(game.gold,Math.ceil(data.economy.get(node.rank).run_income*2));
 for(const p of plan){const cost=jewelPayment(node.rank,p.key,p.target);game.storage.materials[cost.id]=cost.count*(Math.ceil(node.battles/3)+1);}
 const initial={...game.storage.materials},startG=game.gold,ctx=adventureContextV4(data,game,node.id);
 const quote=quoteAdventureEffectsV4(game,ctx,plan),session=new GameSession({storage:new MemoryStorage()});session.startNew(game);
 startRun(data,session,{dungeonId:node.id,worldStoneId:stone.id,stoneId:'00',seed,adventureSelection:plan,adventureQuote:quote});
 const result={clears:0,battles:0,wins:0,bossWins:0,bossBattles:0,questions:0,grossG:0,spentG:quote.gold,spentJ:Object.values(quote.materials).reduce((a,b)=>a+b,0),dropJ:0,dropE:0,dropI:0,dropL:0,timeout:0,...emptyCost()};
 for(let step=0;session.run&&step<node.battles*5+20;step++){
  flushPendingLoot(data,session);const r=session.run;
  if(r.state==='cleared'){result.clears=1;returnToTown(data,session);break;}
  if(r.state==='return_point'){continueRun(session);continue;}
  if(r.state==='bounty_choice'){chooseWorldBounty(data,session,'skip',r.bountyEncounter.instanceId);continue;}
  if(!r.battle){
   useInterBattleItems(data,session.game,'standard',result,maxHp);
   for(const [i,p] of plan.entries())if(!combatIncenseSlots(r)[ADVENTURE_SLOTS_V4[i]]){
    const q=quoteAdventureEffectsV4(session.game,adventureContextV4(data,session.game,node.id),[p]);
    updateAdventureCombatV4(data,session,ADVENTURE_SLOTS_V4[i],p,q);
    result.spentG+=q.gold;result.spentJ+=Object.values(q.materials).reduce((a,b)=>a+b,0);
   }
   startNextBattle(data,session);if(!session.run.battle)continue;
  }
  const b=session.run.battle,boss=b.enemies.some(e=>e.boss&&!e.bounty);
  globalThis.__championMemo=true;
  let measured;try{measured=runBattle(data,session.game,b,seedFor(seed,r.floor,r.battleIndex),1,'standard',{maxQuestions:400});}finally{globalThis.__championMemo=false;}
  result.battles++;result.bossBattles+=Number(boss);result.questions+=measured.questions;combinedCost(result,measured);
  if(measured.outcome==='timeout'){result.timeout++;break;}
  if(measured.outcome==='win'){result.wins++;result.bossWins+=Number(boss);}
  const settled=afterBattle(data,session);
  if(settled.loot){result.grossG+=settled.loot.gold;const ms=Object.fromEntries(settled.loot.materials.map(m=>[m.id,m.count]));for(const [k,pre] of [['dropJ','adventure_jewel_'],['dropE','equipment_stone_'],['dropI','imprint_stone_'],['dropL','star_luck_']])result[k]+=countMaterials(ms,pre);}
 }
 result.netG=session.game.gold-startG;
 result.netJ=countMaterials(session.game.storage.materials,'adventure_jewel_')-countMaterials(initial,'adventure_jewel_');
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
   const sums={};for(const k of ['clears','battles','wins','bossWins','bossBattles','questions','grossG','spentG','spentJ','dropJ','dropE','dropI','dropL','netG','netJ','timeout'])sums[k]=sum(results,r=>r[k]);
   console.log(JSON.stringify({star,stage,condition,routes:results.length,...sums}));
  }
 }
}
