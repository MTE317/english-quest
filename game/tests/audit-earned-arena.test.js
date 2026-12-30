// Synthetic admission/rollback probes only. Never a natural campaign checkpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStorage} from './helpers.js';
import {loadPublicAdventureData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {LearningStore} from '../js/storage.js';
import {Scheduler} from '../js/srs.js';
import {gainXp} from '../js/character.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {CHAMPION_TIERS,championCanChallenge} from '../js/arena-champions.js';
import {arenaInventory,openArenaFixture,startNativeArena,settleNativeArena,measureNativeArena} from '../verification/night-audit-current/earned-arena.mjs';
const {data,srs,catalog}=await loadPublicAdventureData(),lex=catalog.lexicon;
function synthetic({earnedWord=true,clearedSite=false}={}){
 const game=createNewGame(data,defaultPartySpecs(data)),storage=new MemoryStorage();
 if(earnedWord){
   const store=new LearningStore(storage),scheduler=new Scheduler(srs);
   store.reviewAnswer(lex.words[0].id,scheduler,{id:'synthetic-test-1',correct:true,time:Date.UTC(2026,0,1),index:0});
 }
 if(clearedSite)game.cleared[JOB_ARENA_TIERS[0].gateSiteId]=1;
 return {row:{game,learning:[...storage.m]},source:{kind:'synthetic-admission-test'}};
}
test('current public arena rejects non-earned site and empty review pool',()=>{
 const absent=openArenaFixture(data,lex,synthetic());
 assert.throws(()=>startNativeArena(data,absent,JOB_ARENA_TIERS[0],11),/native gate unavailable/);
 assert.equal(absent.session.run,null);
 const noWords=openArenaFixture(data,lex,synthetic({earnedWord:false,clearedSite:true}));
 assert.throws(()=>startNativeArena(data,noWords,JOB_ARENA_TIERS[0],11),/no earned vocabulary/);
 assert.equal(noWords.session.run,null);
});
test('synthetic legal admission uses native challenge snapshot and seeded actual escape/rollback, both arenas',()=>{
 for(const tier of [JOB_ARENA_TIERS[0],CHAMPION_TIERS[0]]){
   const c=synthetic({clearedSite:true});
   if(tier===CHAMPION_TIERS[0])assert(championCanChallenge(data,c.row.game,tier.id));
   const f=openArenaFixture(data,lex,c),before=arenaInventory(f.session.game);
   const m=measureNativeArena(data,f,tier,347,1,{mode:'escape'});
   assert.ok(['fled','lose'].includes(m.outcome),m.outcome);
   assert.equal(m.rollbackVerified,true);assert.equal(m.diagnosticAbort,false);
   assert.ok(m.questions>0);assert.equal(m.reviewWordsUsed,1);
   assert.deepEqual(arenaInventory(f.session.game),before);
 }
});
test('synthetic actual-engine battle follows earned-only question IDs without importing resources',()=>{
 const f=openArenaFixture(data,lex,synthetic({clearedSite:true})),before=arenaInventory(f.session.game);
 const m=measureNativeArena(data,f,JOB_ARENA_TIERS[0],123,1,{maxQuestions:12});
 assert.ok(m.questions<=12&&m.questions>0);
 assert.equal(m.reviewWordsUsed,1);
 assert.ok(['lose','timeout','fled'].includes(m.outcome));
 assert.equal(m.rollbackVerified,true);
 assert.deepEqual(arenaInventory(f.session.game),before);
});

test('synthetic high-level legal party wins with real engine and first/repeat rewards settle exactly once',()=>{
 for(const tier of [JOB_ARENA_TIERS[0],CHAMPION_TIERS[0]]){
   const c=synthetic({clearedSite:true});
   c.source.kind='synthetic-high-level-reward-test';
   // Deliberate test-only growth, normal legal initial equipment and native
   // unmodified enemy. Never passed through the CLI's earned checkpoint path.
   for(const member of c.row.game.party)gainXp(data,member,1e9);
   const f=openArenaFixture(data,lex,c);
   const first=measureNativeArena(data,f,tier,745,1,{maxQuestions:240});
   assert.equal(first.outcome,'win',tier.id+':'+JSON.stringify([first.rounds,first.questions,first.hpRemainingPct]));
   if(tier===JOB_ARENA_TIERS[0])assert.equal(first.unlocked.length,tier.jobs.length);
   else assert.ok(first.reward?.gold>0);
   const repeat=measureNativeArena(data,f,tier,745,1,{maxQuestions:240});
   assert.equal(repeat.outcome,'win');
   assert.deepEqual(repeat.unlocked,[]);assert.equal(repeat.reward,null);
 }
});
