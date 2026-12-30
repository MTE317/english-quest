import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {jewelPayment} from '../../js/material-economy-a.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../../js/magic-stone-unique-data.js';
import {focusForWeapon,quoteLegalPaidEffects,currentPaidCandidates,settlementFixtureCandidates,assertUnpaidSettlementRows,coreCostsFromRecipes,currentCoreEquivalent,stopReached} from './public-economy-policy.mjs';
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const d=await loadPublicGameData(),fresh=()=>createNewGame(d,defaultPartySpecs(d)),n=d.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
test('current public catalog and native core rules, no historical constants used',()=>{
 assert.equal(d.fixedEquipmentCatalog.size,1457);
 assert.equal(magicStoneCatalog.listItems().length,738);
 assert.equal(MAGIC_STONE_UNIQUE_MATERIALS.length,186);
 assert.deepEqual(coreCostsFromRecipes(),[5,15,25]);
 assert.equal(currentCoreEquivalent({ms_core_low:14,ms_core_mid:1,ms_core_high:1},2),2);
 assert.equal(currentCoreEquivalent({ms_core_low:2,ms_core_mid:1},1),1);
});
test('free focus is independent of actual paid 3-slot quote and departure debit',()=>{
 const g=fresh();g.gold=10_000_000;
 const ctx=adventureContextV4(d,g,n.id),desired=settlementFixtureCandidates(ctx,'public-3slot',0);
 for(const {key,target} of desired){const cost=jewelPayment(n.rank,key,target);g.storage.materials[cost.id]=cost.count;}
 const {chosen,quote}=quoteLegalPaidEffects(d,g,n,desired);
 assert.equal(chosen.length,3);assert.equal(quote.slots.length,3);
 const focus=focusForWeapon(d,n,d.fixedEquipmentCatalog.atStar(n.rank).find(x=>x.category==='weapon').subtype);
 assert.equal(focus.mode,'precise');
 const oldGold=g.gold,oldStock={...g.storage.materials},session=new GameSession({storage:new Storage()});
 assert(session.startNew(g));
 startRun(d,session,{dungeonId:n.id,stoneId:'00',seed:127,equipmentFocus:focus,adventureSelection:chosen,adventureQuote:quote});
 assert.deepEqual(session.run.equipmentFocus,focus);
 assert.equal(oldGold-session.game.gold,quote.gold+d.worldRoutes.expeditionFee);
 for(const [id,count] of Object.entries(quote.materials))assert.equal(oldStock[id]-(session.game.storage.materials[id]??0),count);
 assert.equal(Object.keys(session.run.incense).length,3);
});
test('no earned jewels means paid candidates may be rejected; never silently use removed equipment effects',()=>{
 const g=fresh(),ctx=adventureContextV4(d,g,n.id);
 g.storage.materials={};
 const out=quoteLegalPaidEffects(d,g,n,[{key:'offense',target:'physical'}]);assert.equal(out.chosen.length,0);assert.equal(out.rejected.length,1);
 assert.throws(()=>quoteLegalPaidEffects(d,g,n,[{key:'precise',target:{category:'weapon',kind:'sword'}}]),/廃止/);
 assert.throws(()=>settlementFixtureCandidates(ctx,'3slot',0),/Obsolete/);
 const publicKeys=currentPaidCandidates(ctx,{combat:true,bounty:true,monster:true}).map(e=>e.key);
 assert.ok(publicKeys.every(k=>['offense','bounty','monster','discovery'].includes(k)));
});
test('conditional resampling refuses paid, mixed provenance, historical, or negative material rows',()=>{
 const row={kind:'settlement',effectProfile:'none',baselineSHA:'new',materials:{ms_core_low:1},effectGold:0,effectMaterials:{}};
 assert.equal(assertUnpaidSettlementRows([row],{expectedSHA:'new'}),'new');
 assert.throws(()=>assertUnpaidSettlementRows([row,{...row,baselineSHA:'old'}]),/mixed measurement/);
 assert.throws(()=>assertUnpaidSettlementRows([{...row,baselineSHA:undefined}]),/historical/);
 assert.throws(()=>assertUnpaidSettlementRows([{...row,effectProfile:'public-3slot'}]),/paid fixture/);
 assert.throws(()=>assertUnpaidSettlementRows([{...row,materials:{ms_core_low:-1}}]),/net debit/);
 assert.throws(()=>assertUnpaidSettlementRows([row,{...row,focusProfile:'precise'}]),/mixed focus/);
});
test('independent regional stop target rejects early ★3 success when requesting ★12',()=>{
 const status={finalBossStar:3,endgameMainCleared:false};
 assert.equal(stopReached('first-regional-3',status),true);
 assert.equal(stopReached('first-regional-12',status),false);
 assert.equal(stopReached('map20-main',status),false);
});
