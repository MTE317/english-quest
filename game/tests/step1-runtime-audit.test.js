import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {dropRefreshPool,dropRefreshPreview,rollOrdinaryBattleGear} from '../js/drop-refresh.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {seededRng} from './helpers.js';

const data=await loadLiveData();
test('全★の現行通常装備候補・固定効果・実抽選は旧制作情報を参照しない',()=>{
  const poisoned={...data,legacyDropCraft:{get(){throw Error('旧制作への参照');}}};
  const generation=data.dropRefreshRoleIdentityVersion;
  const options={lineupGeneration:generation,introEquipmentTrial:true,cloakAccessoryTrial:true};
  let count=0;
  for(let star=1;star<=12;star++){
    const pool=dropRefreshPool(data,star,generation);
    assert.deepEqual(dropRefreshPool(poisoned,star,generation),pool);
    for(const row of pool)for(const def of row.defs){
      assert.ok(data.introEquipmentTrial.rows.has(def.id));
      assert.deepEqual(dropRefreshPreview(poisoned,def,options),dropRefreshPreview(data,def,options));
      count++;
    }
    const g=createNewGame(data,defaultPartySpecs(data));
    assert.deepEqual(
      rollOrdinaryBattleGear(poisoned,structuredClone(g),star,seededRng(123+star),()=>1,options,30),
      rollOrdinaryBattleGear(data,structuredClone(g),star,seededRng(123+star),()=>1,options,30));
  }
  assert.ok(count>1000);
});
