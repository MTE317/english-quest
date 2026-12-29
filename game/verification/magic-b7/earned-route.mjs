// Diagnostic only: gate-restricted baseline route vs a known next-star scouting route,
// both use identical actually-earned town checkpoint and #999 native equipment solver.
// No free items or resources. Uses real expedition, auto-recovery, retreat item, settlement.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {GameSession} from '../../js/save.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {equipRecommended,canEquip,maxHp,maxMp,gearDef} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems,isBossBattle} from '../../js/dungeon.js';
import {quoteAdventureEffectsV4,adventureContextV4} from '../../js/adventure-effects-v4.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {getPolicy,retreatReason} from '../step2-simulation/policy.mjs';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const d=await loadLiveData({fixedEquipmentPublicRelease:true}),c=JSON.parse(readFileSync(process.argv[2],'utf8')),g=structuredClone(c.game),baselineSite=process.argv[3],targetStar=6,p=getPolicy('standard');
const ids=game=>[...game.storage.gear,...game.party.flatMap(x=>Object.values(x.equip).filter(Boolean))].map(e=>e.uid).sort((a,b)=>a-b);
const beforeIds=ids(g);const beforeMagic=JSON.stringify(g.magicStoneV1);
for(const m of g.party){equipRecommended(d,g,m,{targetStar});assert(equipmentWeight(d,m).ok);for(const [s,e] of Object.entries(m.equip))if(e)assert(canEquip(d,m,s,e).ok);}
assert.deepEqual(ids(g),beforeIds);assert.equal(JSON.stringify(g.magicStoneV1),beforeMagic);
recoverTownParty(d,g);
const entries=g.worldJourney.stones.flatMap(stone=>worldEntries(d,g,stone).map(node=>({stone,node})));
const baseline=entries.find(x=>x.node.id===baselineSite&&x.node.rank===targetStar-1);assert(baseline);
const next=entries.filter(x=>x.node.rank===targetStar).sort((a,b)=>Number(Boolean(a.node.bossId||Object.keys(a.node.fixedBattles??{}).length))-Number(Boolean(b.node.bossId||Object.keys(b.node.fixedBattles??{}).length))||(a.node.level??0)-(b.node.level??0)||a.node.id.localeCompare(b.node.id))[0];
assert(next,'no genuine accessible next-star site');
const weaponStars=g.party.map(m=>gearDef(d,m.equip.weapon).star);
console.log(JSON.stringify({kind:'fixture',trip:c.trip,baseline:baseline.node.id,scout:next.node.id,weaponStars,normalGate:weaponStars.slice().sort((a,b)=>a-b)[1]+1,levels:g.party.map(m=>m.lv),gold:g.gold,items:g.items,magic:g.magicStoneV1.instances.length,equip:g.party.map(m=>m.equip),sameOwned:true}));
for(let i=0;i<+(process.env.DRAWS??4);i++)for(const [mode,{node,stone}] of [['baseline',baseline],['scout',next]]){
 const original=structuredClone(g),s=new GameSession({storage:new Storage(),now:()=>1700000000000});assert(s.startNew(original));
 const seed=seedFor('earned-route',c.trip,i),q=quoteAdventureEffectsV4(s.game,adventureContextV4(d,s.game,node.id),[]);
 const startingGold=s.game.gold,startingItems={...s.game.items},startGear=new Set(s.game.storage.gear.map(x=>x.uid));
 startRun(d,s,{dungeonId:node.id,worldStoneId:stone,stoneId:'00',seed,adventureSelection:[],adventureQuote:q});
 let battles=0,wins=0,questions=0,outcome=null,retreat=null,guard=0,diag=[];
 while(s.run){
  assert(++guard<250,'expedition watchdog');
  if(s.run.state==='cleared'){returnToTown(d,s);outcome='clear';break;}
  if(s.run.state==='loot'||s.run.pendingLoot?.length){flushPendingLoot(d,s);continue;}
  if(s.run.state==='return_point'){continueRun(s);continue;}
  if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,'challenge',s.run.bountyEncounter.instanceId);continue;}
  if(battles&&!s.run.battle){autoRecover(d,s.game,{useItems:true});const party=s.game.party,boss=isBossBattle(d,s.run);
   retreat=retreatReason(p,{canReturn:returnItems(d,s.game,s.run).includes('return_feather'),alive:party.filter(m=>m.hp>0).length,hpRatio:party.reduce((n,m)=>n+Math.max(0,m.hp),0)/party.reduce((n,m)=>n+maxHp(d,m),0),mpRatio:party.reduce((n,m)=>n+Math.max(0,m.mp),0)/Math.max(1,party.reduce((n,m)=>n+maxMp(d,m),0)),hasLoot:Boolean(s.run.backpack?.gear?.length),isBoss:boss});
   if(retreat){returnToTown(d,s,'return_feather');outcome='retreat';break;}
  }
  if(!s.run.battle)startNextBattle(d,s);if(s.run.state==='bounty_choice')continue;
  const b=s.run.battle,bd=worldDataForRun(d,s.run);assert(b);
  const result=runBattle(bd,s.game,b,seedFor(seed,battles,b.enemies.map(e=>e.monsterId).join(',')),1,'standard',{maxQuestions:300});
  diag.push({role:b.encounterKind==='bounty'?'bounty':b.enemies.some(e=>e.boss)?'boss':'field',enemyIds:b.enemies.map(e=>e.monsterId),...result});
  battles++;questions+=result.questions;if(result.outcome==='timeout'){outcome='timeout';break;}assert(s.save());
  afterBattle(d,s);if(result.outcome!=='win'){outcome=result.outcome;break;}wins++;
  if(s.run?.pendingLoot?.length)flushPendingLoot(d,s);
 }
 console.log(JSON.stringify({kind:'route',mode,star:node.rank,site:node.id,seed,trial:i,outcome,wins,battles,questions,retreat,startingGold,goldDelta:s.game.gold-startingGold,itemsUsed:Object.fromEntries(Object.entries(startingItems).map(([k,n])=>[k,n-(s.game.items[k]??0)]).filter(([,n])=>n>0)),retainedGear:s.game.storage.gear.filter(e=>!startGear.has(e.uid)).length,diag}));
}
