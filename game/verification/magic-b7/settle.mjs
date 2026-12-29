// Conditional successful expedition settlement, NOT actual combat or natural play.
// Each site starts from a fresh synthetic discovered town, same-seed initial and repeat cases.
// The live reward and sale functions are used; no synthetic magic stones or material additions.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown} from '../../js/dungeon.js';
import {quoteAdventureEffectsV4,adventureContextV4} from '../../js/adventure-effects-v4.js';
import {sellGear} from '../../js/town.js';
import {seedFor} from '../step2-simulation/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
assert(d.fixedEquipmentPublicRelease&&d.currentBattleOnly);
const sample=+(process.env.SAMPLES??2),salt=+(process.env.SALT??43021),sales=(process.env.SALES??'.7,.3').split(',').map(Number);
const stars=process.argv.slice(2).map(Number),filter=new Set(stars.length?stars:Array.from({length:12},(_,i)=>i+1));
const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&filter.has(n.rank)&&(!process.env.SITE||n.id===process.env.SITE));
const diff=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,(b[k]??0)-(a[k]??0)]).filter(([,v])=>v));
for(const n of nodes){for(const first of (process.env.FIRSTS==='repeat'?[false]:process.env.FIRSTS==='first'?[true]:[true,false]))for(let trial=0;trial<sample;trial++){
 const seed=seedFor('magicB7',salt,n.id,trial,first),g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
 // The initial budget is only a fixture to enable town departure; reported rewards are deltas.
 g.gold=1e7;g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);g.worldJourney.seen=d.worldRoutes.nodes.filter(n=>!n.pending).map(n=>n.key);
 if(!first)g.cleared[n.id]=1;
 const effectProfile=process.env.EFFECT_PROFILE??'none',effects=[];
 if(effectProfile!=='none'){
  // Pre-existing extras for the conditional paid-effect reference only.
  // Count these debits separately, not as new reward materials.
  for(const id of d.materials.keys())if(/^(exploration_crystal_|star_luck_|adventure_jewel_)/.test(id))g.storage.materials[id]=1000;
  const c=trial%10,weapon=d.fixedEquipmentCatalog.atStar(n.rank).find(x=>x.category==='weapon');
  if(effectProfile==='reference'){
   effects.push(c<6?{key:'search',target:{category:'weapon'}}:{key:'precise',target:{category:'weapon',kind:weapon.subtype}});
   if(c===0||c===1)effects.push({key:'quantity'});
   if(c===2&&!first)effects.push({key:'quality'});
   if(c===3)effects.push({key:'offense',target:'physical'});
  }else if(effectProfile==='3slot'){
   effects.push({key:'precise',target:{category:'weapon',kind:weapon.subtype}},{key:'quantity'},first?{key:'offense',target:'physical'}:{key:'quality'});
  }
 }
 if(process.env.HIGHEST==='12'){for(const x of d.worldRoutes.nodes.filter(x=>x.rank===12&&d.worldDiscovery.kindByKey[x.key]==='main'))g.cleared[x.id]=1;if(first)delete g.cleared[n.id];}
 const s=new GameSession({storage:new Storage()});assert(s.startNew(g));
 const before={...s.game.storage.materials},oldGold=s.game.gold,oldGear=new Set(s.game.storage.gear.map(x=>x.uid));
 const q=quoteAdventureEffectsV4(s.game,adventureContextV4(d,s.game,n.id),effects);
 const stone=d.worldRoutes.stones.find(x=>x.region===(n.region??1));assert(stone,n.id);
 startRun(d,s,{dungeonId:n.id,worldStoneId:stone.id,stoneId:'00',seed,adventureSelection:effects,adventureQuote:q});
 if(process.env.MAGIC_RNG_SALT!==undefined){assert(Number.isSafeInteger(s.run.magicStoneRewardRng));s.run.magicStoneRewardRng=(s.run.magicStoneRewardRng^Number(process.env.MAGIC_RNG_SALT))>>>0;assert(s.save());}
 let count=0,battles=0,bounties=0,enemyIds=[],pendingBefore=0;
 while(s.run){
  if(++count>400)throw Error(n.id+' settlement watchdog');
  if(s.run.state==='cleared'){returnToTown(d,s);break;}
  if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,'challenge',s.run.bountyEncounter.instanceId);continue;}
  if(s.run.state==='return_point'){continueRun(s);continue;}
  if(s.run.pendingLoot?.length){pendingBefore+=s.run.pendingLoot.length;flushPendingLoot(d,s);continue;}
  if(!s.run.battle)startNextBattle(d,s);
  if(!s.run.battle)continue;
  const b=s.run.battle;enemyIds.push(b.enemies.map(e=>e.monsterId));bounties+=Number(b.enemies.some(e=>e.bounty));
  b.enemies.forEach(e=>e.hp=0);b.result='win';afterBattle(d,s);battles++;
 }
 assert(!s.run,'return failed');
 const banked=s.game.storage.gear.filter(x=>!oldGear.has(x.uid));
 const earnedGold=s.game.gold-oldGold, materials=diff(before,s.game.storage.materials);
 const saleScenarios={};
 for(const rate of sales){
  const x=structuredClone(s.game),rng=rngFor(seedFor(seed,'sell')),gold=x.gold;let sold=0;
  for(const gear of banked){if(rng()<rate){sellGear(d,x,gear.uid);sold++;}}
  saleScenarios[String(rate)]={sold,saleGold:x.gold-gold,netGold:earnedGold+x.gold-gold};
 }
 console.log(JSON.stringify({kind:'settlement',site:n.id,star:n.rank,first,trial,seed,effectProfile,effects:effects.map(e=>e.key),effectGold:q.gold,effectMaterials:q.materials,grossGold:earnedGold+q.gold,gearSignature:banked.map(x=>x.id+':'+x.quality),highest:process.env.HIGHEST??'same',battles,bounties,banked:banked.length,earnedGold,saleScenarios,materials,enemyIds,pendingBefore}));
}}
