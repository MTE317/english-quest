import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../js/save.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { createMagicStoneRecipeCatalog } from '../js/magic-stone-transactions.js';
import { emptyMagicStoneState } from '../js/magic-stone-state.js';
import { magicStoneContext, executeTownMagicStoneCommand, quoteTownMagicStoneCraft } from '../js/magic-stone-town.js';

class MemoryStorage {
  m=new Map();
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
const fixtureGame=()=>({gold:2000,party:[{id:'m1',lv:1,equip:{weapon:{uid:1,id:'test_sword'}}},{id:'m2',lv:1,equip:{weapon:null}}],
  storage:{gear:[],materials:{ms_core_low:10}},magicStoneV1:emptyMagicStoneState(),
  catalog:{monsters:['test_dragon']}});
const fixtureData=()=>({equipment:new Map([['test_sword',{id:'test_sword',slot:'weapon',kind:'sword'}]]),
  monsters:new Map([['test_dragon',{types:['dragon']}],['hidden_demon',{types:['demon']}]] )});
const itemId='gem_blade_elem_fire_low';
const commonId='gem_all_support_mp_low';
const command=(session,type,fields,requestId)=>({type,...fields,requestId,expectedRevision:session.game.magicStoneV1.revision});

test('real town adapter: actual weapon definition, known species, production crafting locked without approved recipe master',()=>{
  const session=new GameSession({storage:new MemoryStorage()});
  assert.ok(session.startNew(fixtureGame()));
  const data=fixtureData(),ctx=magicStoneContext(data,session.game);
  assert.equal(ctx.weaponGroup(session.game.party[0]),'blade');
  assert.equal(ctx.weaponGroup(session.game.party[1]),null);
  assert.deepEqual(ctx.knownRaces,new Set(['dragon']));assert.equal(ctx.star,1);
  const cmd=command(session,'craft',{itemId,recipeIndex:0,qty:1},'craft:disabled');
  assert.throws(()=>quoteTownMagicStoneCraft(session,data,cmd),/まだ解禁/);
  assert.throws(()=>executeTownMagicStoneCommand(session,data,cmd),/まだ解禁/);
  assert.equal(session.game.gold,2000);assert.equal(session.game.magicStoneV1.instances.length,0);
});
test('real town adapter transaction + save integration with explicit complete synthetic test recipe catalog',async()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.ok(session.startNew(fixtureGame()));
  const data=fixtureData();
  // This fixture is never imported by game code and is NOT a production recipe design.
  data.magicStoneRecipesV1=createMagicStoneRecipeCatalog(magicStoneCatalog.listItems().map(item=>({
    itemId:item.itemId,gold:500,options:[[{id:'ms_core_low',qty:1}]]
  })));
  const c=command(session,'craft',{itemId,recipeIndex:0,qty:1},'craft:fire');
  assert.equal(quoteTownMagicStoneCraft(session,data,c).affordable,true);
  assert.equal((await session.quoteMagicStoneCraft(data,c)).affordable,true);
  assert.deepEqual((await session.executeMagicStoneCommand(data,c)).uids,['ms:1']);
  assert.throws(()=>executeTownMagicStoneCommand(session,data,command(session,'equip',{uid:'ms:1',memberId:'m2',slotIndex:0},'equip:wrong')),/グループ/);
  executeTownMagicStoneCommand(session,data,command(session,'equip',{uid:'ms:1',memberId:'m1',slotIndex:0},'equip:ok'));
  executeTownMagicStoneCommand(session,data,command(session,'craft',{itemId:commonId,recipeIndex:0,qty:1},'craft:common'));
  executeTownMagicStoneCommand(session,data,command(session,'equip',{uid:'ms:2',memberId:'m2',slotIndex:0},'equip:common'));
  assert.equal(session.game.gold,1000);
  const again=new GameSession({storage});
  assert.equal(again.game.magicStoneV1.instances[0].ownerMemberId,'m1');
  assert.equal(again.game.magicStoneV1.instances[1].ownerMemberId,'m2');
  assert.deepEqual(executeTownMagicStoneCommand(again,data,c).uids,['ms:1']);assert.equal(again.game.gold,1000);
});
