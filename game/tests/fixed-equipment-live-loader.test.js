import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData,loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {rollOrdinaryBattleGear} from '../js/drop-refresh.js';
import {AFFIX_DESIGN_V4} from '../js/affix-design-v4.js';
import {seededRng} from './helpers.js';

test('旧装備・カタログ併読・公開版のキャッシュを分離し、比較用の旧抽選結果を維持する',async()=>{
  const originalFetch=globalThis.fetch;
  const [historical,staging,released]=await Promise.all([
    loadLiveData(),loadLiveData({includeFixedEquipmentCatalog:true}),loadPublicGameData(),
  ]);
  assert.strictEqual(globalThis.fetch,originalFetch);
  assert.equal(historical.fixedEquipmentCatalog,undefined);
  assert.equal(historical.previewFixedEquipmentDrops,undefined);
  assert.notStrictEqual(staging,historical);
  assert.equal(staging.fixedEquipmentCatalog.size,1457);
  assert.deepEqual([...staging.equipment.keys()],[...historical.equipment.keys()]);
  assert.notStrictEqual(released,staging);
  assert.notStrictEqual(released,historical);
  assert.equal(released.fixedEquipmentPublicRelease,true);
  assert.equal(staging.fixedEquipmentPublicRelease,false);
  assert.strictEqual(released,await loadLiveData({fixedEquipmentPublicRelease:true}));
  for(let star=1;star<=12;star++){
    const draws=staging.previewFixedEquipmentDrops({star,role:"boss"},seededRng(star));
    assert.equal(draws.length,3);
    assert.ok(draws.every(d=>staging.fixedEquipmentCatalog.get(d.id)));
    const loot=data=>{
      const game=createNewGame(data,defaultPartySpecs(data));
      return rollOrdinaryBattleGear(data,game,star,seededRng(star),()=>1,
        {affixDesignVersion:AFFIX_DESIGN_V4,introEquipmentTrial:true,cloakAccessoryTrial:true},1);
    };
    assert.deepEqual(loot(staging),loot(historical));
  }
  assert.strictEqual(await loadLiveData(),historical);
  assert.strictEqual(globalThis.fetch,originalFetch);
});
