import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIAL_A_SITES, MATERIAL_A_JEWELS } from '../js/material-economy-a-data.js';
import { materialASite, jewelId, jewelPayment, rollBattleMaterialA, rollClearMaterialA } from '../js/material-economy-a.js';

const highway = 'map1_highway', shore = 'map3_wave_shore';
const bounty = jewelId('bounty'), water = jewelId('ward:water');
const sitesFor = family => Object.entries(MATERIAL_A_SITES)
  .filter(([,site])=>site.jewel===family);
const jewelsOnly = rewards => Object.fromEntries(Object.entries(rewards)
  .filter(([id])=>id.startsWith('adventure_jewel_')));
const fixed = {fixedEquipment:true, magicRng:()=>0};

test('賞金首の宝珠が★1から入手可能になり、交換後も両宝珠の産地数を維持する', () => {
  assert.equal(Object.keys(MATERIAL_A_SITES).length,123);
  assert.equal(Object.keys(MATERIAL_A_JEWELS).length,20);
  assert.equal(materialASite(highway).star,1);
  assert.equal(materialASite(highway).jewel,'bounty');
  assert.equal(materialASite(shore).star,3);
  assert.equal(materialASite(shore).jewel,'ward:water');
  assert.equal(sitesFor('bounty').length,6);
  assert.equal(sitesFor('ward:water').length,6);
  assert.equal(Math.min(...sitesFor('bounty').map(([,s])=>s.star)),1);
  assert.equal(Math.min(...sitesFor('ward:water').map(([,s])=>s.star)),3);
  assert.deepEqual(jewelPayment(1,'bounty'),{id:bounty,count:3,gold:180});
});

test('公開固定装備の通常戦は交換後の宝珠を従来の10%で抽選する', () => {
  for (const [site,star,id] of [[highway,1,bounty],[shore,3,water]]) {
    const enemies = [{id:'slime',role:'normal',types:['amorphous']}];
    assert.deepEqual(jewelsOnly(rollBattleMaterialA(site,star,enemies,()=>.09999,fixed)),{[id]:1});
    assert.deepEqual(jewelsOnly(rollBattleMaterialA(site,star,enemies,()=>.1,fixed)),{});
  }
});

test('公開固定装備の踏破報酬は賞金首の宝珠50%・戦闘用宝珠30%を維持する', () => {
  for (const [site,star,id,rate] of [[highway,1,bounty,.5],[shore,3,water,.3]]) {
    for (const first of [true,false]) {
      assert.deepEqual(jewelsOnly(rollClearMaterialA(site,star,first,()=>rate-.00001,undefined,1,fixed)),{[id]:1});
      assert.deepEqual(jewelsOnly(rollClearMaterialA(site,star,first,()=>rate,undefined,1,fixed)),{});
    }
  }
});
