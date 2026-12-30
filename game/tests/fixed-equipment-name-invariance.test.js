import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { buildFixedEquipmentCatalog, FIXED_EQUIPMENT_FILES, FIXED_EQUIPMENT_SCHEMA, fixedEquipmentPerformance } from '../js/fixed-equipment.js';
import { fixedGearDefinition } from '../js/fixed-equipment-combat.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { computeStats } from '../js/character.js';
import { sellPrice } from '../js/town.js';

const exceptName = ({name,...rest})=>rest;

test('装備名だけを更新しても全1457件・品質4段階の性能、売値、初期6人の能力は不変', async()=>{
  const data=await loadLiveData({fixedEquipmentPublicRelease:true});
  const packs=await Promise.all(FIXED_EQUIPMENT_FILES.map(async file=>
    JSON.parse(await readFile(new URL('../../data/'+file,import.meta.url),'utf8'))));
  let index=0;
  for(const pack of packs) for(const model of pack.models) model.name='改名試験'+(++index);
  const changed={...data,fixedEquipmentCatalog:buildFixedEquipmentCatalog(packs)};
  let compared=0;
  for(const model of data.fixedEquipmentCatalog.models) for(let quality=0;quality<4;quality++) {
    const item={id:model.id,uid:1,quality,equipmentSchema:FIXED_EQUIPMENT_SCHEMA};
    const before=fixedEquipmentPerformance(data.fixedEquipmentCatalog,item);
    const after=fixedEquipmentPerformance(changed.fixedEquipmentCatalog,item);
    assert.notEqual(before.name,after.name);
    assert.deepEqual(exceptName(after),exceptName(before),model.id);
    assert.deepEqual(exceptName(fixedGearDefinition(changed,item)),exceptName(fixedGearDefinition(data,item)),model.id);
    assert.equal(sellPrice(changed,item),sellPrice(data,item),model.id);
    compared++;
  }
  assert.equal(compared,5828);
  const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  assert.equal(game.party.length,6);
  for(const m of game.party) assert.deepEqual(computeStats(changed,structuredClone(m)),computeStats(data,structuredClone(m)),m.job);
});
