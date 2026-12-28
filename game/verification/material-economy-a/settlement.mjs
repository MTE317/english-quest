import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, afterBattle, flushPendingLoot, chooseWorldBounty, continueRun, returnToTown } from '../../js/dungeon.js';
import { sellPrice } from '../../js/town.js';
import { stackSellPrice } from '../../js/shop-selling.js';
import { dismantle } from '../../js/workshop.js';
import { quoteAdventureEffectsV4, adventureContextV4 } from '../../js/adventure-effects-v4.js';
// Conditional reward-path audit, not a combat win-rate test. Every generated
// battle is settled as a victory, all encountered bounties are challenged,
// no effects are purchased, and a seeded 60% of banked gear is dismantled.
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const d=await loadLiveData(process.env.BASELINE==='1'?{materialCleanup:false}:{}),nodes=d.worldRoutes.nodes.filter(n=>!n.pending), rand=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(const [i,n] of nodes.entries()){
 const sum={star:n.rank,id:n.id,clears:0,e:0,i:0,j:0,l:0,gear:0,salvaged:0,luckGrades:[0,0,0],imprintGrades:[0,0,0],materials:{},gold:0,gearSale:0,essenceSale:0,manaSale:0,mana:0,strength:0,essences:0};
 for(let j=0;j<Number(process.env.SAMPLES_PER_SITE??3);j++){
  const seed=1000+i*100+j,g=createNewGame(d,defaultPartySpecs(d));g.gold=1e7;
  g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);g.worldJourney.seen=nodes.map(n=>n.key);g.cleared[n.id]=1;
  const s=new GameSession({storage:new Storage()});s.startNew(g);
  const q=quoteAdventureEffectsV4(g,adventureContextV4(d,g,n.id),[]);
  const stone=d.worldRoutes.stones.find(x=>x.region===(n.region??1));
  startRun(d,s,{dungeonId:n.id,worldStoneId:stone.id,stoneId:'00',seed,adventureSelection:[],adventureQuote:q});
  let count=0;
  while(s.run){
   if(++count>200)throw Error(n.id+' guard');
   if(s.run.state==='cleared'){returnToTown(d,s);break;}
   if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,'challenge',s.run.bountyEncounter.instanceId);continue;}
   if(s.run.state==='return_point'){continueRun(s);continue;}
   if(s.run.pendingLoot.length){flushPendingLoot(d,s);continue;}
   if(!s.run.battle)startNextBattle(d,s);
   if(!s.run.battle)continue;
   s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';afterBattle(d,s);
  }
  sum.gold+=s.game.gold-1e7;
  const rng=rand(seed),gear=[...s.game.storage.gear];sum.gear+=gear.length;for(const item of gear)if(rng()<.6){dismantle(d,s.game,item,rng);sum.salvaged++;}else sum.gearSale+=sellPrice(d,item);
  for(const [k,v] of Object.entries(s.game.storage.materials)){if(k.startsWith('equipment_stone_'))sum.e+=v;if(k.startsWith('adventure_jewel_'))sum.j+=v;
   if(k.startsWith('mana_star_')){sum.mana+=v;sum.manaSale+=stackSellPrice(d,'material',k)*v;}
   if(k.startsWith('enhancement_stone_star_'))sum.strength+=v;
   if(k.startsWith('essence_')){sum.essences+=v;sum.essenceSale+=stackSellPrice(d,'material',k)*v;}
   const grade=['low','mid','high'].findIndex(g=>k.endsWith('_'+g));
   if(k.startsWith('imprint_stone_')){sum.i+=v;sum.imprintGrades[grade]+=v;}if(k.startsWith('star_luck_')){sum.l+=v;sum.luckGrades[grade]+=v;}
   if(/^(equipment_stone_|imprint_stone_|star_luck_|adventure_jewel_)/.test(k))sum.materials[k]=(sum.materials[k]??0)+v;}
  sum.clears++;
 }
 console.log(JSON.stringify(sum));
}
