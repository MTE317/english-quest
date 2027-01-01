// Verification policies only. Production item-carry.js is the authority.
import assert from 'node:assert/strict';
import {carrySummary,validateCarrySelection,prepareCarrySelection,assertItemCarry} from '../../js/item-carry.js';
import {itemShopStock,buyItem} from '../../js/town.js';

export const CARRY_PROFILES=Object.freeze({
  light:Object.freeze({hp:3,mp:3,cure:1,revive:1,other:1}),
  standard:Object.freeze({hp:5,mp:7,cure:3,revive:3,other:1}),
  full:Object.freeze({hp:6,mp:8,cure:2,revive:3,other:1}),
  status:Object.freeze({hp:4,mp:7,cure:5,revive:3,other:1}),
  reviveHeavy:Object.freeze({hp:5,mp:5,cure:2,revive:7,other:1}),
  mpHeavy:Object.freeze({hp:4,mp:10,cure:2,revive:3,other:1}),
});
const positive=items=>Object.fromEntries(Object.entries(items??{}).filter(([,n])=>n>0));

// Deterministic named kits. Shop rank is a comparison convention, NOT
// a game shop lock. Cure assortment covers different status groups.
export function profileSelection(data,game,star,profile,mode='dungeon'){
  const counts=CARRY_PROFILES[profile];assert(counts,'Unknown carry profile: '+profile);
  assert(['dungeon','arena'].includes(mode));
  const stock=itemShopStock(data,game).filter(x=>x.item.shopRank<=star);
  const best=effect=>{
    const entry=stock.filter(x=>x.item.effect===effect)
      .sort((a,b)=>b.item.value-a.item.value||a.price-b.price||a.item.id.localeCompare(b.item.id))[0];
    assert(entry,'No shop item for '+effect);return entry.item.id;
  };
  const selection={[best('heal_hp')]:counts.hp,[best('heal_mp')]:counts.mp,[best('revive_pct')]:counts.revive};
  const cures=star>=3?['purify_draught','awaken_draught','clarity_draught']:star>=2?
    ['antidote','numb_remedy','wake_herb','throat_drop','eye_drops']:['antidote','numb_remedy','blood_salve','eye_drops'];
  for(let i=0;i<counts.cure;i++){
    const id=cures[i%cures.length];selection[id]=(selection[id]??0)+1;
  }
  selection[mode==='arena'?'reveal_talisman':'return_feather']=counts.other;
  assert(Object.keys(selection).every(id=>stock.some(x=>x.item.id===id)),'profile item missing from comparison shop rank');
  const clean=validateCarrySelection(data,selection,selection,mode);
  assert.deepEqual(carrySummary(data,clean,mode).counts,counts);
  return clean;
}

// Purchase only missing items, within a real money budget. Never inject
// stock, upgrade items for free, or substitute for missing items. The
// declared target and attainable selection are intentionally separate.
export function purchaseProfile(data,game,target,budget,mode='dungeon'){
  validateCarrySelection(data,target,target,mode);
  assert(Number.isSafeInteger(budget)&&budget>=0);
  const before=game.gold;
  const stock=itemShopStock(data,game);
  for(const [id,want] of Object.entries(target)){
    const entry=stock.find(x=>x.item.id===id);assert(entry,'not sold: '+id);
    const n=Math.min(Math.max(0,want-(game.items[id]??0)),Math.floor(Math.min(game.gold,budget-(before-game.gold))/entry.price));
    if(n>0)buyItem(data,game,id,n);
  }
  const {selection,missing}=prepareCarrySelection(data,game.items,target,mode);
  validateCarrySelection(data,game.items,selection,mode);
  return {target,selection,missing,cost:before-game.gold};
}

export function carryStart(data,session,selection,mode='dungeon'){
  assert.equal(session.run?.itemCarry?.version,1,'current carry initialization missing');
  assertItemCarry(data,session.game,session.run);
  assert.deepEqual(session.run.itemCarry.initial,selection,'departure must honor explicit selection');
  assert.deepEqual(positive(session.game.items),selection,'town supplies leaked into adventure');
  return {mode,initial:{...selection},...carrySummary(data,selection,mode)};
}

export function carryRemaining(data,session){
  assert.equal(session.run?.itemCarry?.version,1,'current carry initialization missing');
  assertItemCarry(data,session.game,session.run);
  return positive(session.game.items);
}

export function carryAudit(data,departure,remaining,used){
  const clean=validateCarrySelection(data,departure.initial,remaining,departure.mode);
  assert.deepEqual(clean,positive(remaining));
  for(const id of new Set([...Object.keys(departure.initial),...Object.keys(used)])){
    assert.equal((departure.initial[id]??0)-(clean[id]??0),used[id]??0,'carry use ledger mismatch: '+id);
  }
  const remainingSummary=carrySummary(data,clean,departure.mode);
  return {...departure,remaining:clean,remainingCounts:remainingSummary.counts,remainingTotal:remainingSummary.total,
    used:positive(used),exhausted:Object.keys(departure.counts).filter(id=>departure.counts[id]>0&&remainingSummary.counts[id]===0)};
}
