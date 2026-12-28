import test from 'node:test';
import assert from 'node:assert/strict';
import {loadData} from '../../sim/balance.mjs';
import {MemoryStorage} from './helpers.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {memberCombatGeneration} from '../js/combat-rulebook.js';
import {makeGear,computeStats} from '../js/character.js';
import {craftAccess,canBrew} from '../verification/legacy-adventure-v3/workshop.js';
import {GameSession,SAVE_VERSION} from '../js/save.js';
import {SAVE_KEY,LEARNING_KEY} from '../js/storage.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown} from '../js/dungeon.js';

// Historical combat/equipment/recipe release contract, not V4.
const configured=loadData({worldLayout:'map5',adventureV4:false});
const legacy=loadData({worldLayout:'map5',rules:'legacy',adventureV4:false});
const party=d=>createNewGame(d,defaultPartySpecs(d));

test('release file values activate DEX, equipment and recipes together in the actual data loader',()=>{
 const data=configured,game=party(data),member=game.party[0];
 assert.deepEqual([data.equipmentRules.activeHandsGeneration,data.equipmentRules.activeAffixGeneration,data.combatRulebook.activeGeneration],[1,2,1]);
 assert.equal(memberCombatGeneration(data,member),1);
 assert.ok(computeStats(data,member).dex>0);
 assert.equal(game.individualWeaponRules,true);
 const access=craftAccess(data,data.equipment.get('cr1_sword'),1);
 assert.equal(access.recipe.status,'public');
 assert.equal(craftAccess(data,data.equipment.get('sword_t1'),1),null);
 game.facilities.alchemy=7;game.gold=50000;
 game.storage.materials={essence_humanoid_demon_3:1,map5_null_eyris_mat:2};
 const recipe=data.alchemyRecipes.find(r=>r.id==='rc_buff_str_3');
 assert.equal(canBrew(data,game,recipe),true);
 assert.equal(canBrew(legacy,game,legacy.alchemyRecipes.find(r=>r.id===recipe.id)),false);
});

test('a configured release finishes an earlier-rule expedition before activating new rules and preserving the warehouse',()=>{
 const storage=new MemoryStorage(),oldSession=new GameSession({storage});
 storage.setItem(LEARNING_KEY,'{"v":2,"words":{}}');
 const original=party(legacy);
 const keep=makeGear(original,'sword_t1',{enh:3,affixes:{STR:8}});
 original.storage.gear.push(keep);
 oldSession.startNew(original);
 startRun(legacy,oldSession,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:legacy.worldRoutes.startStone,quizState:{asked:0},seed:31});
 startNextBattle(legacy,oldSession);
 let session=new GameSession({storage});
 normalizeGame(configured,session.game,session.run);
 assert.equal(session.state.version,SAVE_VERSION);
 assert.equal(session.run.battle.combatRulesGeneration,undefined);
 assert.ok(storage.getItem(SAVE_KEY));
 for(let i=0;i<3;i++){
   if(!session.run.battle)startNextBattle(configured,session);
   const battle=session.run.battle;
   assert.ok(!battle.individualWeaponRules);
   battle.enemies.forEach(e=>{e.hp=0;});battle.result='win';
   afterBattle(configured,session);flushPendingLoot(configured,session);
 }
 returnToTown(configured,session);
 const before=storage.getItem(SAVE_KEY),oldTown=JSON.parse(before);
 normalizeGame(configured,session.game);
 assert.equal(session.save(),true);
 assert.equal(storage.getItem(SAVE_KEY+'.beforeV4'),null);
 const next=new GameSession({storage});
 assert.equal(next.state.version,SAVE_VERSION);assert.equal(next.run,null);
 assert.equal(next.game.gold,oldTown.game.gold);
 assert.equal(next.game.storage.gear.filter(e=>e.uid===keep.uid).length,1);
 assert.deepEqual(next.game.storage.gear.find(e=>e.uid===keep.uid),keep);
 assert.equal(storage.getItem(LEARNING_KEY),'{"v":2,"words":{}}');
});

// Actual live loader must activate V4, not merely carry the JSON flag.
test('public live loader activates V4 and retires alchemy and powder',async()=>{
 const {loadLiveData}=await import('../verification/difficulty-design/live-data.mjs');
 const data=await loadLiveData(),game=party(data);
 assert.equal(data.balance.loot_refresh.adventureV4.enabled,true);
 assert.equal(game.adventureDesignVersion,4);
 assert.equal(data.alchemyRecipes.length,0);
 assert.equal(data.materials.has('enchant_powder'),false);
 assert.equal(data.materials.has('star_luck_crystal_1'),false);
 assert.equal(data.materials.has('star_luck_low'),true);
 assert.equal(game.adventureStoneVersion,3);
});
