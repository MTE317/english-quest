import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {rollOrdinaryBattleGear} from '../js/drop-refresh.js';
import {AFFIX_DESIGN_V4} from '../js/affix-design-v4.js';
import {seededRng} from './helpers.js';

test('fixed catalog opt-in is distinct from public generation, and legacy loot remains identical',async()=>{
  const publicData=await loadLiveData();
  assert.equal(publicData.fixedEquipmentCatalog,undefined);
  assert.equal(publicData.previewFixedEquipmentDrops,undefined);
  const staging=await loadLiveData({includeFixedEquipmentCatalog:true});
  assert.notStrictEqual(staging,publicData);
  assert.equal(staging.fixedEquipmentCatalog.size,1457);
  assert.deepEqual([...staging.equipment.keys()],[...publicData.equipment.keys()]);
  for(let star=1;star<=12;star++){
    const draws=staging.previewFixedEquipmentDrops({star,role:"boss"},seededRng(star));
    assert.equal(draws.length,3);
    assert.ok(draws.every(d=>staging.fixedEquipmentCatalog.get(d.id)));
    const loot=data=>{
      const game=createNewGame(data,defaultPartySpecs(data));
      return rollOrdinaryBattleGear(data,game,star,seededRng(star),()=>1,
        {affixDesignVersion:AFFIX_DESIGN_V4,introEquipmentTrial:true,cloakAccessoryTrial:true},1);
    };
    assert.deepEqual(loot(staging),loot(publicData));
  }
  assert.strictEqual(await loadLiveData(),publicData);
});
