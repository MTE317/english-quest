import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {CARRY_PROFILES,profileSelection} from '../verification/star13-readiness/carry-profiles.mjs';
import {carrySummary,validateCarrySelection,prepareCarrySelection} from '../js/item-carry.js';

test('合計20個のみの現行持ち込み: ★1–3の6構成と復元・21個拒否',async()=>{
 const d=await loadPublicGameData(),g=createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
 for(const star of [1,2,3])for(const profile of Object.keys(CARRY_PROFILES))for(const mode of ['dungeon','arena']){
  const kit=profileSelection(d,g,star,profile,mode),summary=carrySummary(d,kit,mode);
  assert.deepEqual(summary.counts,CARRY_PROFILES[profile]);assert(summary.total<=20);
  assert.deepEqual(prepareCarrySelection(d,kit,kit,mode).selection,kit);
  const id=Object.keys(kit)[0],tooMuch={...kit,[id]:kit[id]+21-summary.total};
  assert.throws(()=>validateCarrySelection(d,tooMuch,tooMuch,mode),/合計20個/);
 }
});
