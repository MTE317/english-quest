import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createGearCoverageLedger} from './gear-coverage-ledger.mjs';

test('gear evidence ledger keeps every design ID and separates real equip, tagged battle, and unsupported rows',async()=>{
  const live=await loadLiveData();
  const equipmentBefore=[...live.equipment.keys()];
  const input={sourceCommit:'f08020f91a003d218deac52384de6b6a23c24366',live};
  const ledger=await createGearCoverageLedger(input);
  const {equipment,affixFamilies,effects,summary}=ledger;
  assert.deepEqual([equipment.length,affixFamilies.length,effects.length],[758,56,181]);
  const ids=rows=>rows.map(r=>r.id).sort();
  assert.deepEqual(affixFamilies.flatMap(row=>row.designIds).sort(),ids(effects));
  assert.deepEqual(ids(equipment.filter(r=>r.individualEvidence?.battle==='direct')),
    ['cr1_ring','craft_resist_elem_res_slash','greatsword_t2']);
  const resistance=effects.find(r=>r.id==='ELEM_RES:slash');
  assert.equal(resistance.individualEvidence.runtime,'battle');
  assert.equal(effects.find(r=>r.id==='ELEM_RES:pierce').individualEvidence,null);
  assert.equal(effects.find(r=>r.id==='ELEM_RES:none').fixtureAllowlist.fixed,false);
  assert.equal(effects.find(r=>r.id==='STATUS_ON_HIT:poison').fixtureAllowlist.prepared,false);
  assert.equal(equipment.find(r=>r.id==='staff_t2').common.result,'adapter-rejected');
  assert.equal(equipment.find(r=>r.id==='cr1_ring').rarePlus5.result,'equip-only');
  assert.equal(equipment.find(r=>r.id==='ring_t2').individualEvidence.battle,'control-only');
  assert.equal(Object.values(summary.equipmentCommon).reduce((a,b)=>a+b),758);
  assert.equal(Object.values(summary.equipmentRarePlus5).reduce((a,b)=>a+b),758);
  assert.deepEqual([...live.equipment.keys()],equipmentBefore);
  assert.deepEqual(await createGearCoverageLedger(input),ledger);
});
