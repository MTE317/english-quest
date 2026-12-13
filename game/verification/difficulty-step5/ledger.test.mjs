import {before,test} from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {describeSnapshot,coverage} from './ledger.mjs';
let data,s;
before(async()=>{
  data=await loadLiveData();
  s={star:1,stage:'S0',profile:'standard',partySeed:1,composition:'balanced',diary:false,
    source:{kind:'native'},game:createNewGame(data,defaultPartySpecs(data))};
});
test('native 6-person loadout, weight, stats and resistances without mutation',()=>{
  const orig=structuredClone(s),x=describeSnapshot(data,s);
  assert.equal(x.party.length,6);
  assert.ok(x.party.every(m=>m.lv===1&&m.weight.ok&&m.attributes.hp>0&&m.status.length>0));
  assert.ok(x.equipmentCount>0&&x.sameStar===x.equipmentCount);
  assert.deepEqual(s,orig);
});
test('duplicate UID and negative inventory are rejected',()=>{
  const x=structuredClone(s);
  x.game.storage.gear.push(x.game.party[0].equip.weapon);
  assert.throws(()=>describeSnapshot(data,x),/duplicate item UID/);
  x.game.storage.gear.pop();
  x.game.storage.materials.invalid=-1;
  assert.throws(()=>describeSnapshot(data,x),/inventory quantities/);
});
test('missing cells are never filled with simulated ideals',()=>{
  const r=coverage([s,{...s,diary:true},{...s,stage:'S4',source:{synthetic:true}}]);
  assert.equal(r.length,35);
  assert.equal(r.filter(x=>x.measured).length,1);
  assert.equal(r[0].standardIndependentSeeds,1);
  assert.equal(r[4].naturalStates,0);
});
