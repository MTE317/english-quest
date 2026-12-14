import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { makeGear } from '../../js/character.js';
import { dismantle,enhanceQuote,enhance } from '../../js/workshop.js';
import { withStones,enhancementAudit } from './stone-model.mjs';
const live = await loadLiveData();
const make = data => createNewGame(data,defaultPartySpecs(data));
test('settings isolate candidates from the real recipe, combat and pricing maps', () => {
 const pair=withStones(live,'C');
 assert.equal(pair.balance.equipment_economy.starStones.salvage.common,2);
 assert.equal(live.balance.equipment_economy.starStones.salvage.common,1);
 assert.equal(pair.balance.loot,live.balance.loot);
 assert.equal(pair.balance.equipment_economy.workshopIncomeByStar,live.balance.equipment_economy.workshopIncomeByStar);
 for(const arm of ['A','B','C','D','E','F','G']){
  const data=withStones(live,arm), g=make(data), gear=g.party[0].equip.weapon,q=enhanceQuote(data,g,gear);
  assert.equal(q.odds,1); assert.equal(q.stone.count,arm==='E'?1:2);
  assert.equal(q.stone.lowerRatio,arm==='G'?2:3);
  assert.equal(q.price,enhanceQuote(live,g,gear).price);
 }
});
test('B carries half a stone per ★; no gold or gear added; E pays 1 stone at deterministic +1', () => {
 const data=withStones(live,'B'),g=make(data),audit=enhancementAudit(data,'B','standard',1),gold=g.gold;
 const id='enhancement_stone_star_1';
 for(let i=0;i<2;i++){
  const gear=makeGear(g,g.party[0].equip.weapon.id,{rarity:'common'});
  g.storage.gear.push(gear);
  audit.dispose('dismantle',g,gear,()=>dismantle(data,g,gear));
  assert.equal(g.storage.materials[id],i===0?1:3);
 }
 assert.equal(g.storage.gear.length,0);assert.equal(g.gold,gold);
 assert.deepEqual(audit.finish().table[1].salvages,{common:2});
 assert.equal(audit.finish().table[1].stones,3);
 const cheaper=withStones(live,'E');
 const gear=g.party[0].equip.weapon;
 const q=enhanceQuote(cheaper,g,gear);
 audit.enhance(g,gear,()=>enhance(cheaper,g,gear,()=>assert.fail('100% path must not roll')));
 assert.equal(g.gold,gold-q.price);assert.equal(g.storage.materials[id],2);
 assert.equal(audit.finish().table[1].enhancementSuccesses,1);
});
