import test from 'node:test';
import assert from 'node:assert/strict';
import { MAGIC_CORE_IDS, MAGIC_CORE_CONVERSION, planMagicCorePayment } from '../js/magic-stone-core-payment.js';
import { createMagicStoneRecipeCatalog, quoteMagicStoneCraft, planMagicStoneCommand } from '../js/magic-stone-transactions.js';
import { MAGIC_STONE_RECIPES } from '../js/magic-stone-recipe-data.js';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { emptyMagicStoneState, MAGIC_STONE_TOWN_TX } from '../js/magic-stone-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { MemoryStorage } from './helpers.js';

const [low,mid,high]=MAGIC_CORE_IDS;
const asDebits=plan=>Object.fromEntries(plan.payments.map(({id,qty})=>[id,qty]));
const fixture=(materials={},gold=200000)=>({gold,party:[{id:'m1',lv:1,equip:{weapon:null}}],
  storage:{gear:[],materials:{...materials}},catalog:{monsters:[]},magicStoneV1:emptyMagicStoneState()});
const ctx=recipes=>({recipes,star:1,knownRaces:new Set(),weaponGroup:()=>null});
const query=(itemId,recipeIndex=0,qty=1)=>({itemId,recipeIndex,qty});
const command=(g,fields,quoteToken,requestId='make:1')=>({type:'craft',...fields,expectedRevision:g.magicStoneV1.revision,requestId,...(quoteToken===undefined?{}:{quoteToken})});
const highItem='gem_blade_elem_fire_high',midItem='gem_blade_race_dragon_mid',lowItem='gem_all_support_mp_low';
const imprint='ms_imprint_test',unique='ms_unique_test';
const smallCatalog=createMagicStoneRecipeCatalog([
  {itemId:lowItem,gold:1500,options:[[{id:low,qty:5},{id:imprint,qty:1},{id:unique,qty:1}]]},
  {itemId:midItem,gold:20000,options:[[{id:mid,qty:15},{id:imprint,qty:2},{id:unique,qty:1}]]},
  {itemId:highItem,gold:100000,options:[[{id:high,qty:25},{id:imprint,qty:3},{id:unique,qty:1}]]},
],{complete:false});

test('core conversion has the exact 3 and 5 rates, consumes only full groups, prefers the lower band',()=>{
  assert.deepEqual(MAGIC_CORE_CONVERSION,{lowPerMid:3,midPerHigh:5});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:14,[mid]:1,[high]:25},high,25)),{[low]:12,[mid]:1,[high]:24});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:14,[mid]:0,[high]:25},high,25)),{[high]:25});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:16,[mid]:10,[high]:25},high,2)),{[low]:15,[mid]:5});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:46,[mid]:14},mid,15)),{[low]:45});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:14,[mid]:20},mid,15)),{[low]:12,[mid]:11});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:5,[mid]:999,[high]:999},low,2)),{[low]:2});
  assert.deepEqual(asDebits(planMagicCorePayment({[low]:376},high,25)),{[low]:375});
  const missing=planMagicCorePayment({[low]:374},high,25);
  assert.deepEqual(asDebits(missing),{[low]:360,[high]:1});
  assert.equal(missing.payments.find(x=>x.id===high).missing,1);
  assert.equal(missing.equivalentOwned,24);
  const huge=planMagicCorePayment({[low]:Number.MAX_SAFE_INTEGER,[mid]:Number.MAX_SAFE_INTEGER,[high]:Number.MAX_SAFE_INTEGER},high,25);
  assert.deepEqual(asDebits(huge),{[low]:375});
  assert.equal(huge.equivalentOwned,Number.MAX_SAFE_INTEGER);
  for(const bad of [-1,1.5,NaN,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>planMagicCorePayment({[low]:bad},mid,1),/所持数/);
});

test('craft quote, actual payment and maximum quantity agree for mixed and lower-only inventory',()=>{
  const context=ctx(smallCatalog),g=fixture({[low]:14,[mid]:1,[high]:25,[imprint]:9,[unique]:3});
  const before=structuredClone(g),fields=query(highItem),quote=quoteMagicStoneCraft(g,context,fields);
  assert.equal(quote.affordable,true);
  assert.equal(quote.materials.find(x=>x.id===high).owned,26);
  assert.equal(quote.materials.find(x=>x.id===high).ownedActual,25);
  assert.equal(quote.conversion.converted,1);assert.equal(quote.maxCraftable,1);
  assert.deepEqual(asDebits(quote),{[low]:12,[mid]:1,[high]:24,[imprint]:3,[unique]:1});
  const {nextGame,result}=planMagicStoneCommand(g,context,command(g,fields,quote.quoteToken));
  assert.deepEqual(g,before);
  assert.deepEqual(nextGame.storage.materials,{[low]:2,[high]:1,[imprint]:6,[unique]:2});
  assert.equal(nextGame.gold,100000);
  assert.deepEqual(result.payments,quote.payments.map(({id,qty})=>({id,qty})));
  assert.deepEqual(result.uids,['ms:1']);assert.equal(nextGame.magicStoneV1.instances[0].ownerMemberId,null);

  const batch=fixture({[low]:92,[imprint]:4,[unique]:2},40000);
  const q2=quoteMagicStoneCraft(batch,context,query(midItem,0,2));
  assert.equal(q2.maxCraftable,2);assert.equal(q2.affordable,true);
  assert.deepEqual(asDebits(q2),{[low]:90,[imprint]:4,[unique]:2});
  assert.deepEqual(planMagicStoneCommand(batch,context,command(batch,query(midItem,0,2),q2.quoteToken)).nextGame.storage.materials,{[low]:2});
});

test('only material and gold conditions apply, even advanced rank, unencountered race and no weapon',()=>{
  const g=fixture({[low]:375,[imprint]:3,[unique]:1},100000);
  const quote=quoteMagicStoneCraft(g,ctx(smallCatalog),query(highItem));
  assert.equal(quote.affordable,true);
  assert.doesNotThrow(()=>planMagicStoneCommand(g,ctx(smallCatalog),command(g,query(highItem),quote.quoteToken)));
  const race=fixture({[low]:45,[imprint]:2,[unique]:1},20000);
  assert.doesNotThrow(()=>planMagicStoneCommand(race,ctx(smallCatalog),command(race,query(midItem))));
});

test('no partial debits for missing core, other material, gold or invalid quantity; stale quote and request replays',()=>{
  const g=fixture({[low]:375,[high]:25,[imprint]:3,[unique]:1},100000);
  const fields=query(highItem),context=ctx(smallCatalog);
  const q=quoteMagicStoneCraft(g,context,fields),cmd=command(g,fields,q.quoteToken),before=structuredClone(g);
  const changed=structuredClone(g);changed.storage.materials[low]-=1;
  assert.equal(quoteMagicStoneCraft(changed,context,fields).affordable,true);
  assert.throws(()=>planMagicStoneCommand(changed,context,cmd),/見積が古く/);
  const next=planMagicStoneCommand(g,context,cmd);
  assert.deepEqual(planMagicStoneCommand(next.nextGame,context,cmd).result,next.result);
  assert.equal(planMagicStoneCommand(next.nextGame,context,cmd).replayed,true);
  assert.throws(()=>planMagicStoneCommand(next.nextGame,context,{...cmd,qty:2}),/取引ID/);
  assert.deepEqual(g,before);
  for(const variant of [
    {...g,gold:99999},fixture({[low]:374,[imprint]:3,[unique]:1},100000),
    fixture({[low]:375,[imprint]:2,[unique]:1},100000),fixture({[low]:375,[imprint]:3},100000),
  ]){
    const old=structuredClone(variant),quote=quoteMagicStoneCraft(variant,context,fields);
    assert.equal(quote.affordable,false);assert.equal(quote.maxCraftable,0);
    assert.throws(()=>planMagicStoneCommand(variant,context,command(variant,fields,quote.quoteToken)),/足りません/);
    assert.deepEqual(variant,old);
  }
  for(const qty of [-1,0,1.5,1001,Number.MAX_SAFE_INTEGER])
    assert.throws(()=>quoteMagicStoneCraft(g,context,query(highItem,0,qty)),/数量|個数/);
});

test('real GameSession write failure rollback and re-open retry with idempotent mixed payment',()=>{
  const g=fixture({[low]:14,[mid]:1,[high]:25,[imprint]:3,[unique]:1},100000);
  const storage=new MemoryStorage(),s=new GameSession({storage});assert.ok(s.startNew(g));
  const context=ctx(smallCatalog),fields=query(highItem),quote=quoteMagicStoneCraft(s.game,context,fields);
  const cmd=command(s.game,fields,quote.quoteToken);
  const execute=session=>session.transactTown(game=>{
    const {nextGame,result}=planMagicStoneCommand(game,context,cmd);
    Object.assign(game,nextGame);return result;
  },MAGIC_STONE_TOWN_TX);
  const raw=storage.getItem(SAVE_KEY),before=structuredClone(s.game);
  const original=s.store.write;s.store.write=()=>false;
  assert.throws(()=>execute(s),/保存/);assert.deepEqual(s.game,before);assert.equal(storage.getItem(SAVE_KEY),raw);
  s.store.write=original;
  assert.deepEqual(execute(s).uids,['ms:1']);
  const reopened=new GameSession({storage});
  assert.deepEqual(execute(reopened).uids,['ms:1']);
  assert.equal(reopened.game.gold,0);assert.deepEqual(reopened.game.storage.materials,{[low]:2,[high]:1});
  assert.equal(reopened.game.magicStoneV1.instances.length,1);
});

test('all 738 actual recipe IDs and every option: exact, each one short, 1G short, batches, no duplicate settlement',()=>{
  const recipes=createMagicStoneRecipeCatalog(MAGIC_STONE_RECIPES);
  const context=ctx(recipes);
  assert.equal(MAGIC_STONE_RECIPES.length,738);
  assert.equal(magicStoneCatalog.listItems().length,738);
  let options=0,missing=0,lowerOnly=0;
  for(const row of MAGIC_STONE_RECIPES)for(const [index,option] of row.options.entries()){
    options++;
    const fields=query(row.itemId,index),storage=Object.fromEntries(option.map(m=>[m.id,m.qty]));
    const g=fixture(storage,row.gold),q=quoteMagicStoneCraft(g,context,fields);
    assert.equal(q.affordable,true,row.itemId);assert.equal(q.maxCraftable,1);
    assert.deepEqual(asDebits(q),storage);
    const cmd=command(g,fields,q.quoteToken),result=planMagicStoneCommand(g,context,cmd);
    assert.equal(result.nextGame.gold,0);assert.deepEqual(result.nextGame.storage.materials,{});
    assert.deepEqual(planMagicStoneCommand(result.nextGame,context,cmd).result,result.result);
    for(const m of option){
      missing++;
      const short=fixture({...storage,[m.id]:m.qty-1},row.gold);
      assert.equal(quoteMagicStoneCraft(short,context,fields).affordable,false,row.itemId);
      assert.throws(()=>planMagicStoneCommand(short,context,command(short,fields)),/足りません/);
    }
    const poor=fixture(storage,row.gold-1);
    assert.equal(quoteMagicStoneCraft(poor,context,fields).affordable,false);
    assert.throws(()=>planMagicStoneCommand(poor,context,command(poor,fields)),/足りません/);
    const batch=fixture(Object.fromEntries(option.map(m=>[m.id,m.qty*2])),row.gold*2);
    const q2=quoteMagicStoneCraft(batch,context,query(row.itemId,index,2));
    assert.equal(q2.maxCraftable,2);assert.equal(q2.affordable,true);
    const d2=planMagicStoneCommand(batch,context,command(batch,query(row.itemId,index,2),q2.quoteToken));
    assert.deepEqual(d2.result.uids,['ms:1','ms:2']);assert.deepEqual(d2.nextGame.storage.materials,{});
    // Main and alternate recipes also work when higher-band raw cores are
    // provided entirely from lower-tier holdings, with a remaining fragment.
    const core=option.find(m=>m.id===mid||m.id===high);
    if(core){
      lowerOnly++;
      const modified={...storage};delete modified[core.id];
      modified[low]=core.qty*(core.id===mid?3:15)+1;
      const converted=fixture(modified,row.gold),qc=quoteMagicStoneCraft(converted,context,fields);
      assert.equal(qc.affordable,true,row.itemId);
      const convertedResult=planMagicStoneCommand(converted,context,command(converted,fields,qc.quoteToken));
      assert.deepEqual(convertedResult.nextGame.storage.materials,{[low]:1});
    }
  }
  console.log('B1 actual recipes/option paths/material shortage paths/lower-only paths:',738,options,missing,lowerOnly);
});
