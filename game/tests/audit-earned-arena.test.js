// Synthetic admission/rollback probes only. Never a natural campaign checkpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {MemoryStorage} from './helpers.js';
import {loadPublicAdventureData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {LearningStore} from '../js/storage.js';
import {Scheduler} from '../js/srs.js';
import {gainXp} from '../js/character.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {CHAMPION_TIERS,championCanChallenge} from '../js/arena-champions.js';
import {arenaInventory,openArenaFixture,startNativeArena,settleNativeArena,measureNativeArena,readEarnedCheckpoint} from '../verification/night-audit-current/earned-arena.mjs';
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
   c.row.game.items={potion:50,ether:40,return_feather:5};
   // Deliberate test-only growth, normal legal initial equipment and native
   // unmodified enemy. Never passed through the CLI's earned checkpoint path.
   for(const member of c.row.game.party)gainXp(data,member,1e9);
   const f=openArenaFixture(data,lex,c);
   const first=measureNativeArena(data,f,tier,745,1,{maxQuestions:240,selection:{potion:2,ether:1}});
   assert.equal(first.after.items.return_feather,5);
   assert.equal(first.after.items.potion,50-(first.carry.used.potion??0));
   assert.equal(first.outcome,'win',tier.id+':'+JSON.stringify([first.rounds,first.questions,first.hpRemainingPct]));
   if(tier===JOB_ARENA_TIERS[0])assert.equal(first.unlocked.length,tier.jobs.length);
   else assert.ok(first.reward?.gold>0);
   const repeat=measureNativeArena(data,f,tier,745,1,{maxQuestions:240});
   assert.equal(repeat.outcome,'win');
   assert.deepEqual(repeat.unlocked,[]);assert.equal(repeat.reward,null);
 }
});

test('earned checkpoint rejects mismatched recorded production tree',()=>{
 const baseline=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const tree=path=>execFileSync('git',['rev-parse',baseline+':'+path],{encoding:'utf8'}).trim();
 const base=synthetic({clearedSite:true});
 const dir=mkdtempSync(join(tmpdir(),'earned-arena-tree-test-')),path=join(dir,'invalid.json');
 try{
   // Constructed data is deliberately never accepted as actual recorded play.
   // A valid-looking commit field cannot override inconsistent tree evidence.
   writeFileSync(path,JSON.stringify({...base.row,baselineSHA:baseline,trip:1,totals:{questions:1},
     config:{accuracy:.8,engineTrees:{data:tree('data'),'game/js':'not-the-source-tree'}}}));
   assert.throws(()=>readEarnedCheckpoint(path,baseline),/checkpoint engine tree mismatch: game\/js/);
   writeFileSync(path,JSON.stringify({...base.row,baselineSHA:baseline,trip:1,totals:{questions:1},synthetic:true,
     config:{accuracy:.8,engineTrees:{data:tree('data'),'game/js':tree('game/js')}}}));
   assert.throws(()=>readEarnedCheckpoint(path,baseline),/synthetic fixture/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('both arena replays isolate town stock, reject illegal selection and preserve reserve on rollback',()=>{
 for(const tier of [JOB_ARENA_TIERS[0],CHAMPION_TIERS[0]]){
   const c=synthetic({clearedSite:true});c.row.game.items={potion:50,ether:40,return_feather:5};
   const f=openArenaFixture(data,lex,c),before=arenaInventory(f.session.game);
   assert.throws(()=>startNativeArena(data,f,tier,12,{return_feather:1}),/持ち込めません/);
   assert.throws(()=>startNativeArena(data,f,tier,12,{potion:7}),/6個まで/);
   assert.deepEqual(arenaInventory(f.session.game),before);
   startNativeArena(data,f,tier,12,{potion:2,ether:1});
   assert.deepEqual(f.session.game.items,{potion:2,ether:1});
   assert.deepEqual(f.session.run.snapshot.items,before.items);
   const r=settleNativeArena(data,f,tier);
   assert.equal(r.rollbackVerified,true);assert.deepEqual(arenaInventory(f.session.game),before);
 }
});
