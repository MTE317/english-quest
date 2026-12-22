import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { bountyActionBlock, makeEnemy } from '../js/battle.js';
const d = await loadLiveData();
const bounty = () => ({...makeEnemy(d,'map2_bounty_gald'), bounty:true, boss:false});
const paralysis = d.statusEffects.get('paralysis');

test('連続3枠停止後は賞金首本人の麻痺だけを1枠免除し、再開時も記録を維持する', () => {
  let e = bounty();
  e.statuses.paralysis = {turns:3};
  for (let i=0; i<3; i++) assert.equal(bountyActionBlock(d,e,paralysis,false),paralysis);
  e = JSON.parse(JSON.stringify(e));
  assert.equal(bountyActionBlock(d,e,paralysis,false),null);
  assert.equal(e.statuses.paralysis.turns,3);
  assert.equal(e.bountyBlockedSlots,0);
  assert.equal(bountyActionBlock(d,e,paralysis,false),paralysis);
  bountyActionBlock(d,e,null,false);
  assert.equal(e.bountyBlockedSlots,0);
});
test('罠、睡眠、凍結、スタン、石化が重複した場合や賞金首以外は免除しない', () => {
  const e = bounty();
  e.bountyBlockedSlots=3;
  for (const id of ['sleep','freeze','stun','petrify']) {
    e.statuses={[id]:{turns:1},paralysis:{turns:2}};
    assert.equal(bountyActionBlock(d,e,paralysis,false),paralysis);
    assert.equal(bountyActionBlock(d,e,d.statusEffects.get(id),false).id,id);
  }
  e.statuses={paralysis:{turns:2}};
  assert.equal(bountyActionBlock(d,e,paralysis,true),paralysis);
  delete e.bounty;
  assert.equal(bountyActionBlock(d,e,paralysis,false),paralysis);
});
