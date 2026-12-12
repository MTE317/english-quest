import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readGearMaster } from './gear-master.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const master = readGearMaster(root);
const byId = new Map(master.equipment.map(row=>[row.id,row]));
const byFamily = new Map(master.affixFamilies.map(row=>[row.id,row]));

test('binds all #507 equipment IDs and does not confuse pool eligibility with verified drops', () => {
  assert.equal(byId.size,758);
  assert.equal(master.equipment.filter(row=>row.poolCandidate).length,689);
  const unknownAcquisition = master.unresolved.filter(r=>r.kind==='acquisition-verification');
  assert.equal(unknownAcquisition.length,69);
  assert.deepEqual(Object.fromEntries([1,2,3,4,5,6,7].map(star=>[star,master.equipment.filter(r=>r.star===star).length])),
    {1:113,2:144,3:117,4:108,5:101,6:94,7:81});
  assert.equal(byId.get('u_well_maul').poolCandidate,false);
  assert.equal(byId.get('u_well_maul').weight,7);
  assert.equal(byId.get('sword_t2').base.weaponPower,30);
});

test('keeps physical, ordinary spell, scythe support and signed effect amounts distinct', () => {
  const scythe = byId.get('scythe_t2');
  assert.equal(scythe.base.weaponPower,41);
  assert.equal(scythe.scytheSupport,13);
  assert.equal(scythe.spellSupport,null);
  const pin = byId.get('u_almiraj_pin');
  assert.equal(pin.weight,0);
  assert.equal(pin.base.MP,4);
  assert.equal(pin.fixedEffects.find(v=>v.id==='ELEM_RES:slash').amount,-12);
  assert.equal(byId.get('w2_bow_thunder').addedElement,'thunder');
});

test('has 181 authored IDs plus two historical family aliases and links all fixed occurrences', () => {
  assert.equal(byFamily.size,56);
  assert.equal(master.effectIds.length,183);
  assert.equal(master.effectIds.filter(r=>r.in507).length,181);
  assert.deepEqual(master.effectIds.filter(r=>r.compatibilityAlias).map(r=>r.id),['DOT_POWER','STATUS_RATE']);
  const fixed = master.equipment.flatMap(r=>r.fixedEffects);
  assert.equal(fixed.length,669);
  assert.equal(fixed.filter(r=>r.registryStatus==='compatibility-alias').length,5);
  assert.equal(fixed.filter(r=>r.registryStatus==='unresolved').length,0);
  assert.deepEqual(master.unresolved.filter(r=>r.kind==='fixed-accessory-status-routing').map(r=>r.id),
    ['nd_pollen_ring','cr3_bracelet']);
});

test('retains proposal range scaling separately from special status and fixed-only draws', () => {
  assert.deepEqual(byFamily.get('STR').widths[6],[12,32]);
  assert.deepEqual(byFamily.get('ELEM_DMG').widths[6],[7.5,15]);
  assert.equal(byFamily.get('MND').twoHandMultiplier,1);
  assert.deepEqual(byFamily.get('STATUS_ON_HIT').slotWidths,{weapon:[5,8],accessory:[3,5]});
  assert.equal(byFamily.get('STATUS_ON_HIT').randomTargets.includes('stun'),false);
  assert.equal(byFamily.get('REGEN').widths[6],null);
});

test('regenerates the same ordered data from the same inputs', () => {
  assert.deepEqual(readGearMaster(root),master);
});
