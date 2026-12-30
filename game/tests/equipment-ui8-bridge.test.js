import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../js/save.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { realGameData } from './helpers.js';
import { magicStoneCatalog, magicStoneCapacity } from '../js/magic-stone-catalog.js';
import { emptyMagicStoneState } from '../js/magic-stone-state.js';
import { createMagicStoneRecipeCatalog } from '../js/magic-stone-transactions.js';
import { stoneItems, capacityAt } from '../../docs/design/equipment-ui-20261229/ui7/stone-display-contract.mjs';
import { createTownStoneBridge, readTownStoneView } from '../js/ui/magic-stone-bridge.js';

class MemoryStorage {
  m=new Map();
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
const fire='gem_blade_elem_fire_low', common='gem_all_support_mp_low';
const craft=(itemId,qty=1,recipeIndex=0)=>({itemId,qty,recipeIndex});
function fixture({recipes=true}={}) {
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.ok(session.startNew({gold:2000,party:[
    {id:'m1',lv:20,equip:{weapon:{uid:1,id:'test_sword'}}},{id:'m2',lv:20,equip:{weapon:null}}],
    storage:{gear:[],materials:{ms_core_low:10,ms_core_alt:3}},
    magicStoneV1:emptyMagicStoneState(),catalog:{monsters:['test_dragon']}}));
  const data={equipment:new Map([['test_sword',{id:'test_sword',slot:'weapon',kind:'sword'}]]),
    monsters:new Map([['test_dragon',{types:['dragon']}],['hidden_demon',{types:['demon']}]] )};
  // Synthetic complete catalog for integration tests ONLY; never production.
  if(recipes)data.magicStoneRecipesV1=createMagicStoneRecipeCatalog(magicStoneCatalog.listItems().map(item=>({
    itemId:item.itemId,gold:500,options:[[{id:'ms_core_low',qty:1}],[{id:'ms_core_alt',qty:2}]],
  })));
  let i=0;
  const bridge=createTownStoneBridge(session,data,{newRequestId:()=>`ui8:${++i}`});
  return {session,storage,data,bridge};
}
const state=session=>JSON.stringify(session.game);
async function doAction(bridge,type,fields,returns=[]) {
  const view=await bridge.prepare(type,fields);
  return bridge.confirm(view,returns);
}
test('production craft remains unavailable; read-only projection does not save',async()=>{
  const {session,storage,data,bridge}=fixture({recipes:false});
  const before=state(session),stored=JSON.stringify([...storage.m]),view=bridge.read();
  assert.equal(view.recipesInstalled,false);
  assert.deepEqual(view.members.map(m=>m.capacity),[2,2]);
  assert.deepEqual(view.members.map(m=>m.weaponGroup),['blade',null]);
  assert.deepEqual(view.inventory,[]);
  await assert.rejects(bridge.prepare('craft',craft(fire)),/まだ解禁/);
  assert.equal(state(session),before);
  assert.equal(JSON.stringify([...storage.m]),stored);
  assert.deepEqual(readTownStoneView(session,data),view);
});
test('actual quote, alternative materials and UID inventory; double-click writes once',async()=>{
  const {session,storage,bridge}=fixture(),view=await bridge.prepare('craft',craft(common,1,1));
  assert.deepEqual(view.quote.materials,[{id:'ms_core_alt',qty:2,owned:3,ownedActual:3,missing:0}]);
  assert.deepEqual(view.quote.payments,[{id:'ms_core_alt',qty:2,owned:3,missing:0}]);
  assert.equal(view.quote.gold,500);assert.equal(view.canConfirm,true);
  assert.equal(session.game.gold,2000);
  // Mutating display DTO cannot change the authoritative command.
  view.quote.gold=1;view.previewResult.uids.push('ms:fake');
  const first=bridge.confirm(view);await assert.rejects(bridge.confirm(view),/処理中/);
  const receipt=await first;assert.deepEqual(receipt.uids,['ms:1']);
  assert.equal(session.game.gold,1500);assert.equal(session.game.storage.materials.ms_core_alt,1);
  assert.deepEqual(bridge.read().inventory.map(x=>x.uid),['ms:1']);
  await assert.rejects(bridge.confirm(view),/古く/);
  assert.equal(new GameSession({storage}).game.magicStoneV1.revision,1);
});
test('actual equipped UID, transfer, unequip, wrong weapon and duplicate effect rejection',async()=>{
  const {session,bridge}=fixture();
  await doAction(bridge,'craft',craft(fire));
  await doAction(bridge,'craft',craft(common,2));
  await assert.rejects(bridge.prepare('equip',{uid:'ms:1',memberId:'m2',slotIndex:0}),/グループ/);
  await doAction(bridge,'equip',{uid:'ms:1',memberId:'m1',slotIndex:0});
  await doAction(bridge,'equip',{uid:'ms:2',memberId:'m2',slotIndex:0});
  await assert.rejects(bridge.prepare('equip',{uid:'ms:3',memberId:'m2',slotIndex:1}),/同じ|重複/);
  await doAction(bridge,'transfer',{uid:'ms:2',from:'m2',to:'m1',slotIndex:1});
  assert.equal(bridge.read().members[0].usedKnownCapacity,2);
  assert.deepEqual(bridge.read().members[0].slots.map(s=>s.uid),['ms:1','ms:2']);
  await doAction(bridge,'unequip',{uid:'ms:2'});
  assert.deepEqual(bridge.read().inventory.map(s=>s.uid),['ms:2','ms:3']);
  assert.equal(session.game.gold,500);
});
test('insufficient quote and canceled preview cannot write; changing ordinary state invalidates quote',async()=>{
  const {session,bridge}=fixture();
  const missing=await bridge.prepare('craft',craft(common,5));
  assert.equal(missing.canConfirm,false);
  await assert.rejects(bridge.confirm(missing),/足りません/);
  const view=await bridge.prepare('craft',craft(common));
  bridge.cancel();await assert.rejects(bridge.confirm(view),/古く/);
  const stale=await bridge.prepare('craft',craft(common));
  session.update(game=>{game.gold-=100;});
  await assert.rejects(bridge.confirm(stale),/古く/);
  assert.equal(session.game.gold,1900);assert.equal(session.game.magicStoneV1.revision,0);
});
test('new preview supersedes an async preview; save failure preserves original and requires a new preview',async()=>{
  const {session,storage,bridge}=fixture();
  const first=bridge.prepare('craft',craft(common)), second=bridge.prepare('craft',craft(fire));
  await assert.rejects(first,/古く/);const view=await second;
  const before=state(session),stored=JSON.stringify([...storage.m]);
  const write=storage.setItem.bind(storage);storage.setItem=()=>{throw new Error('quota fixture');};
  await assert.rejects(bridge.confirm(view),/保存/);
  assert.equal(state(session),before);assert.equal(JSON.stringify([...storage.m]),stored);
  storage.setItem=write;
  await assert.rejects(bridge.confirm(view),/古く/);
  await doAction(bridge,'craft',craft(fire));assert.equal(session.game.magicStoneV1.revision,1);
});
test('read-only and in-expedition UI cannot prepare or confirm; unknown stones stay quarantined',async()=>{
  const {session,bridge}=fixture();
  session.game.magicStoneV1.instances.push({uid:'ms:1',itemId:'future_unknown',ownerMemberId:null,slotIndex:null});
  session.game.magicStoneV1.nextUid=2;
  assert.equal(bridge.read().quarantined[0].uid,'ms:1');
  assert.equal(bridge.read().inventory.length,0);
  const view=await bridge.prepare('craft',craft(common));
  session.state.run={dungeonId:'fixture'};
  assert.equal(bridge.read().editable,false);
  await assert.rejects(bridge.confirm(view),/町/);
  await assert.rejects(bridge.prepare('craft',craft(common)),/町/);
  session.state.run=null;
  bridge.cancel();
  // Foreign tab/readonly saves are also rejected by GameSession at commit.
  session.readOnly=true;
  assert.equal(bridge.read().editable,false);
  await assert.rejects(bridge.prepare('craft',craft(common)),/町/);
});

test('real six-member game: weapon removal previews exact return UIDs, preserves common stone and commits only with explicit confirmation',async()=>{
  const data=realGameData(),storage=new MemoryStorage(),session=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.gold=2000;game.storage.materials.ms_core_low=5;game.party.forEach(m=>m.lv=20);
  assert.ok(session.startNew(game));
  data.magicStoneRecipesV1=createMagicStoneRecipeCatalog(magicStoneCatalog.listItems().map(item=>({
    itemId:item.itemId,gold:500,options:[[{id:'ms_core_low',qty:1}]],
  })));
  let i=0;const bridge=createTownStoneBridge(session,data,{newRequestId:()=>`real-ui8:${++i}`});
  const m=bridge.read().members.find(m=>m.weaponGroup==='blade');assert.ok(m);
  await doAction(bridge,'craft',craft(fire));
  await doAction(bridge,'craft',craft(common));
  await doAction(bridge,'equip',{uid:'ms:1',memberId:m.memberId,slotIndex:0});
  await doAction(bridge,'equip',{uid:'ms:2',memberId:m.memberId,slotIndex:1});
  const before=state(session);
  const preview=await bridge.prepare('swapWeapon',{memberId:m.memberId,weaponUid:null});
  assert.deepEqual(preview.change.returnUids,['ms:1']);
  assert.equal(preview.change.group,null);
  assert.equal(state(session),before);
  await assert.rejects(bridge.confirm(preview),/返却/);
  await assert.rejects(bridge.confirm(preview,['ms:2']),/返却/);
  assert.equal(state(session),before);
  const receipt=await bridge.confirm(preview,['ms:1']);
  assert.deepEqual(receipt.returned,['ms:1']);
  const after=bridge.read().members.find(r=>r.memberId===m.memberId);
  assert.equal(after.weaponGroup,null);assert.deepEqual(after.slots.map(s=>s.uid),['ms:2']);
  assert.deepEqual(bridge.read().inventory.map(s=>s.uid),['ms:1']);
  assert.equal(new GameSession({storage}).game.magicStoneV1.instances[0].ownerMemberId,null);
});

test('another tab changes the save before confirmation: authoritative transaction refuses the stale write',async()=>{
  const {session,storage,bridge}=fixture();
  const view=await bridge.prepare('craft',craft(common));
  const other=new GameSession({storage});other.update(game=>{game.gold-=100;});
  const saved=JSON.stringify([...storage.m]);
  await assert.rejects(bridge.confirm(view),/再読み込み/);
  assert.equal(session.game.gold,2000);assert.equal(JSON.stringify([...storage.m]),saved);
});

test('UI7 display projections match every official runtime item and capacity boundary',()=>{
  const planned=stoneItems(magicStoneCatalog.master);
  assert.equal(planned.length,738);
  assert.equal(planned.length,magicStoneCatalog.listItems().length);
  assert.equal(planned.filter(i=>i.exclusive==='proc').length,285);
  assert.ok(!planned.some(i=>i.effectId==='taunt'));
  for(const item of planned) {
    const real=magicStoneCatalog.item(item.id);assert.ok(real,item.id);
    assert.deepEqual(
      [item.name,item.group,item.effectId,item.rank,item.cost,item.minStar,item.value,item.unit,item.exclusive,item.species],
      [real.name,real.group,real.effectId,real.rank,real.cost,real.unlockStar,real.value,real.unit,real.exclusive??'',real.exclusive==='race'?real.target:null],
      item.id);
  }
  for(let lv=1;lv<=120;lv++)assert.equal(magicStoneCatalog.master.capacity.filter(r=>r.min_level<=lv).at(-1).capacity,magicStoneCapacity(lv));
});
