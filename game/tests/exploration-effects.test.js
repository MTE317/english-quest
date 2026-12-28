import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {EXPLORATION_FEES,explorationPatternWeight,hasExplorationMonsters} from '../js/exploration-effects.js';
import {makeEncounter} from '../js/encounter.js';
import {chooseAuthoredFormation} from '../js/encounter-shared.js';
import {GameSession} from '../js/save.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty,seededRng as runRng} from '../js/dungeon.js';
import {MemoryStorage,seededRng} from './helpers.js';
import {jewelPayment} from '../js/material-economy-a.js';
import {hasDiscoveryBoost} from '../js/world-discovery.js';
const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const selection=[{key:'monster'},{key:'discovery'}];

test('全★の探索費用はGのみ・重複/対象指定/残高不足/無効対象を拒否',()=>{
 for(let star=1;star<=12;star++){
  const g=fresh(),n=data.worldRoutes.nodes.find(n=>n.rank===star&&hasExplorationMonsters(data,g,n.id));
  assert(n,star);g.gold=1e9;
  const ctx={...adventureContextV4(data,g,n.id),hasDiscovery:true};
  assert(ctx.hasMonster);
  const q=quoteAdventureEffectsV4(g,ctx,selection);
  assert.deepEqual(q.materials,{});assert.equal(q.gold,EXPLORATION_FEES.monster[star-1]+EXPLORATION_FEES.discovery[star-1]);
  const paid=payAdventureEffectsV4(g,ctx,selection,q);
  assert.equal(paid.game.gold,g.gold-q.gold);assert.deepEqual(paid.game.storage.materials,g.storage.materials);
  if(ctx.hasBounty){
   const bounty=jewelPayment(star,'bounty');g.storage.materials[bounty.id]=bounty.count;
   const trio=quoteAdventureEffectsV4(g,ctx,[...selection,{key:'bounty'}]);
   assert.equal(trio.gold,q.gold+bounty.gold);assert.deepEqual(trio.materials,{[bounty.id]:bounty.count});
   assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[...selection,{key:'bounty'},{key:'offense',target:'physical'}]),/3枠/);
  }
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[selection[0],selection[0]]),/重複/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:'discovery',target:'hidden'}]),/対象指定/);
  assert.throws(()=>quoteAdventureEffectsV4(g,{...ctx,hasDiscovery:false},[selection[1]]),/道がありません/);
  assert.throws(()=>quoteAdventureEffectsV4(g,{...ctx,hasMonster:false},[selection[0]]),/対象がいません/);
  g.gold=q.gold-1;assert.throws(()=>quoteAdventureEffectsV4(g,ctx,selection),/ゴールド/);
 }
});

test('遭遇・討伐の実績で通常・強敵の重みが変わる。固定ボス・賞金首等は対象外',()=>{
 const monsters=new Map(['normal','strong','midboss','boss','bounty'].map(role=>[role,{role}]));
 const d={monsters,materialCleanupVersion:2};
 const g={catalog:{monsters:['strong'],defeats:{}}};
 assert.equal(explorationPatternWeight(d,g,{enemies:['normal','strong']}),5);
 assert.equal(explorationPatternWeight(d,g,{enemies:['strong']}),3);
 assert.equal(explorationPatternWeight(d,g,{enemies:['midboss','boss','bounty']}),1);
 g.catalog.monsters.push('normal');assert.equal(explorationPatternWeight(d,g,{enemies:['normal']}),3);
 g.catalog.defeats.normal=1;assert.equal(explorationPatternWeight(d,g,{enemies:['normal']}),1);
 const f={counts:{1:100},patterns:[{id:'known',count:1,weight:1,enemies:['normal']},{id:'unknown',count:1,weight:1,enemies:['strong']}]};
 assert.equal(chooseAuthoredFormation(f,()=>.4,d,null).id,'known');
 assert.equal(chooseAuthoredFormation(f,()=>.4,d,g).id,'unknown');
 const rng=seededRng(124);let count=0;for(let i=0;i<10000;i++)if(chooseAuthoredFormation(f,rng,d,g).id==='unknown')count++;
 assert(Math.abs(count/10000-.75)<.02,count);
});

test('実公開データで対象がない地点・討伐済み・確定発見だけの地点を拒否',()=>{
 const g=fresh(),first=data.worldRoutes.nodes.find(n=>n.key==='01');
 assert(!hasDiscoveryBoost(data,g,first));
 assert.throws(()=>quoteAdventureEffectsV4(g,adventureContextV4(data,g,first.id),[{key:'discovery'}]),/道がありません/);
 g.catalog??={};g.catalog.defeats=Object.fromEntries([...data.monsters.keys()].map(id=>[id,1]));
 assert(!hasExplorationMonsters(data,g,first.id));
 assert.throws(()=>quoteAdventureEffectsV4(g,adventureContextV4(data,g,first.id),[{key:'monster'}]),/対象がいません/);
});

test('実遠征で2枠を購入・セーブ再開・踏破精算、帰還',()=>{
 const storage=new MemoryStorage();let s=new GameSession({storage});
 const g=fresh(),n=data.worldRoutes.nodes.find(n=>n.key==='02');
 g.worldJourney.seen.push('02');g.gold=100000;
 s.startNew(g);
 const ctx=adventureContextV4(data,s.game,n.id);assert(ctx.hasDiscovery&&ctx.hasMonster);
 const q=quoteAdventureEffectsV4(s.game,ctx,selection);
 const gold=s.game.gold;
 startRun(data,s,{dungeonId:n.id,seed:1234,adventureSelection:selection,adventureQuote:q});
 assert.equal(s.game.gold,gold-q.gold-data.worldRoutes.expeditionFee);
 assert.deepEqual(s.run.adventureEffectsV4,selection);assert.equal(s.run.adventureLockedSlotsV4.length,2);
 s=new GameSession({storage});normalizeSessionGame(data,s);
 assert.deepEqual(s.run.adventureEffectsV4,selection);
 for(let i=0;i<30&&s.run.state!=='cleared';i++){
  flushPendingLoot(data,s);
  if(s.run.state==='bounty_choice'){chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);continue;}
  if(!s.run.battle)startNextBattle(data,s);
  if(!s.run.battle)continue;
  s.run.battle.enemies.forEach(e=>e.hp=0);s.run.battle.result='win';afterBattle(data,s);
 }
 flushPendingLoot(data,s);assert.equal(s.run.state,'cleared');assert(Array.isArray(s.run.worldDiscoveries));
 const found=structuredClone(s.run.worldDiscoveries);s=new GameSession({storage});assert.deepEqual(s.run.worldDiscoveries,found);
 returnToTown(data,s);assert.equal(s.run,null);assert.equal(s.game.cleared[n.id],1);
});

test('公開遠征の実戦で魔物探索が編成抽選に渡される（旧処理削除後も有効）',()=>{
 for(const n of data.worldRoutes.nodes){
  const row=data.dungeonFloors.find(r=>r.dungeonId===n.id&&r.floor===1),formation=row?.worldEncounter?.formation;
  if(!formation||row.worldFixedEncounter)continue;
  for(const p of formation.patterns){
   const game=fresh();game.catalog={monsters:[...new Set(p.enemies)],defeats:Object.fromEntries(p.enemies.map(id=>[id,1]))};
   const weights=formation.patterns.filter(x=>x.count===p.count).map(x=>explorationPatternWeight(data,game,x));
   if(!weights.some(w=>w>1)||!weights.includes(1))continue;
   for(let i=1;i<=100;i++){
    const seed=Math.imul(i,2654435761)>>>0;
    const expected=makeEncounter(data,n.id,1,runRng({rng:seed}),{rowOverride:row,monsterLure:game})[0].formationId;
    const ordinary=makeEncounter(data,n.id,1,runRng({rng:seed}),{rowOverride:row})[0].formationId;
    if(expected===ordinary)continue;
    const stone=data.worldRoutes.stones.find(x=>x.region===(n.region??1));
    if(!game.worldJourney.stones.includes(stone.id))game.worldJourney.stones.push(stone.id);
    if(!game.worldJourney.seen.includes(n.key))game.worldJourney.seen.push(n.key);
    game.gold=1000000;
    const session=new GameSession({storage:new MemoryStorage()});session.startNew(game);
    const selected=[{key:'monster'}],q=quoteAdventureEffectsV4(session.game,adventureContextV4(data,session.game,n.id),selected);
    startRun(data,session,{dungeonId:n.id,worldStoneId:stone.id,seed,adventureSelection:selected,adventureQuote:q});
    // Fix the test RNG AFTER departure's independent bounty-plan draw.
    session.run.rng=seed;session.run.bounty=null;session.save();
    startNextBattle(data,session);assert.equal(session.run.battle.enemies[0].formationId,expected);
    return;
   }
  }
 }
 assert.fail('重みの差を観測できる公開編成がありません');
});
