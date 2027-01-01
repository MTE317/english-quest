import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {carrySummary,validateCarrySelection} from '../js/item-carry.js';
import {CARRY_PROFILES,profileSelection,purchaseProfile,carryAudit} from '../verification/star13-readiness/carry-profiles.mjs';
import {options,prepareFixture} from '../verification/nightly-20261231/expeditions.mjs';

const d=await loadPublicGameData();
test('all 36 profile/star/mode cells comply with current shared carry contract and shop rank',()=>{
  const game=createNewGame(d,defaultPartySpecs(d));
  const totals={light:9,standard:19,full:20,status:20,reviveHeavy:20,mpHeavy:20};
  for(const star of [1,2,3])for(const mode of ['dungeon','arena'])for(const [profile,counts] of Object.entries(CARRY_PROFILES)){
    const selection=profileSelection(d,game,star,profile,mode);
    assert.deepEqual(carrySummary(d,selection,mode),{counts,total:totals[profile]});
    assert.deepEqual(validateCarrySelection(d,selection,selection,mode),selection);
    assert(Object.keys(selection).every(id=>d.items.get(id).shopRank<=star));
    assert.equal(selection.return_feather,mode==='dungeon'?1:undefined);
  }
});
test('real budget and owned stock determine attainable carry, not synthetic refill',()=>{
  const game=createNewGame(d,defaultPartySpecs(d));game.items={potion:1,ether:50};game.gold=0;
  const target=profileSelection(d,game,1,'standard');
  const result=purchaseProfile(d,game,target,0);
  assert.deepEqual(result.selection,{potion:1,ether:7});assert.equal(result.cost,0);
  assert.equal(result.missing.potion,4);assert.equal(game.items.ether,50);
  game.gold=100000;
  const supplied=purchaseProfile(d,game,target,100000);
  assert.deepEqual(supplied.selection,target);
  assert.equal(supplied.cost,100000-game.gold);assert.equal(game.items.ether,50);
});
test('consumption ledger detects replenishment, overspend and undeclared usage',()=>{
  const initial={potion:2,ether:1},departure={mode:'dungeon',initial,...carrySummary(d,initial)};
  const audit=carryAudit(d,departure,{potion:1},{potion:1,ether:1});
  assert.deepEqual(audit.exhausted,['mp']);assert.equal(audit.remainingTotal,1);
  assert.throws(()=>carryAudit(d,departure,{potion:3},{}));
  assert.throws(()=>carryAudit(d,departure,{potion:2},{potion:1,ether:1}));
  assert.throws(()=>carryAudit(d,departure,{potion:2,ether:1},{panacea:1}));
});
test('fixed fixture refuses illegal explicit kit instead of silently trimming',()=>{
  const cfg=options(['--out','ignore','--stars','1','--items','{"potion":21}']);
  assert.throws(()=>prepareFixture(d,1,cfg),/合計20個まで/);
  // Each shop stock cap still applies; the carry cap is a separate total.
  const legal=options(['--out','ignore','--stars','1','--items','{"potion":10,"ether":10}']);
  assert.deepEqual(prepareFixture(d,1,legal).supplies.items,{potion:10,ether:10});
  assert.throws(()=>options(['--out','ignore','--carry-profile','full','--items','{"potion":1}']));
});
