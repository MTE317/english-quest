import test from 'node:test';
import assert from 'node:assert/strict';
import {loadData} from '../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeGear} from '../js/character.js';
import {makeEnemy,createBattle} from '../js/battle.js';
import {spendOnBuild,convertForBuilding,availableBossBuff,chooseTrainingStone} from '../verification/world-progression-v2/spend-policy.mjs';

import {STONE_STAGES} from "../js/workshop-materials.js";
const catalog=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
function fixture(integrated) {
 const data=structuredClone(catalog);
 if(integrated)data.equipmentRules.activeAffixGeneration=2;
 const game=createNewGame(data,defaultPartySpecs(data));
 game.facilities.workshop=7;game.facilities.alchemy=7;game.gold=300000;
 game.party[0].equip.weapon=makeGear(game,'sword_t5',{rarity:'rare',affixes:{STR:2}});
 game.storage.gear.push(makeGear(game,'sword_t1'));
 Object.assign(game.storage.materials,{enhancement_stone_1:50,enchant_powder:50,
  essence_humanoid_demon_3:2,map5_null_eyris_mat:2,essence_beast_dragon_1:3});
 return {data,game};
}

for(const integrated of [false,true])test(`spend policy charges real recipes, improves gear, recovers materials and stays inside budget: integrated=${integrated}`,()=>{
 const {data,game}=fixture(integrated),es=new Set(), initial=game.gold;
 assert.ok(initial>150000);
 const result=spendOnBuild(data,game,()=>0,{reserve:150000,seenReforges:es});
 for(const op of ['salvage','enhance','enchant','brew'])assert.ok(result.events.some(ev=>ev.op===op),op);
 assert.equal(initial-game.gold,Object.values(result.byOp).reduce((n,v)=>n+v,0));
 assert.ok(game.gold>=150000&&initial-game.gold<=result.budget);
 assert.equal(game.storage.gear.length,0);
 assert.equal(es.size,1);
 assert.ok(result.events.find(ev=>ev.op==='enchant').materials.enchant_powder<0);
 assert.ok(result.events.find(ev=>ev.op==='enhance').materials.enhancement_stone_1<0);
 assert.ok(result.events.find(ev=>ev.op==='brew').materials[integrated?'map5_null_eyris_mat':'essence_beast_dragon_1']<0);
});

test('converting in the build scenario leaves real raw material for rank 7 alchemy',()=>{
 const {data,game}=fixture(true);
 game.storage.materials={map5_null_eyris_mat:7};
 convertForBuilding(data,game);
 assert.deepEqual(game.storage.materials,{map5_null_eyris_mat:2,essence_humanoid_demon_3:1});
});

test('discretionary money is optional and item decisions depend on boss context',()=>{
 const {data,game}=fixture(false),before=game.gold;
 const result=spendOnBuild(data,game,()=>0,{reserve:before,seenReforges:new Set()});
 assert.ok(!result.events.some(e=>e.paid>0));
 assert.equal(game.gold,before);assert.ok(result.blocked['enhance:budget']);
 game.items.buff_str_1=1;
 const boss=makeEnemy(data,'goblin',{boss:true,lv:5});
 const b=createBattle(data,game,{enemies:[boss],seed:2});b.round=1;b.turn={side:'ally',i:0};
 assert.equal(availableBossBuff(data,game,b)?.itemId,'buff_str_1');
 b.round++;assert.equal(availableBossBuff(data,game,b),null);
});

test('guided learning chooses the locally needed tier, without creating any stone',()=>{
 const {data,game}=fixture(true);
 const before=structuredClone(game.storage.materials);
 before.enhancement_stone_1=0;game.storage.materials=structuredClone(before);
 assert.equal(chooseTrainingStone(data,game,STONE_STAGES).id,'enhancement_stone_1');
 assert.deepEqual(game.storage.materials,before);
 game.storage.materials.enhancement_stone_1=999;
 assert.equal(chooseTrainingStone(data,game,STONE_STAGES).id,'enhancement_stone_5');
});
