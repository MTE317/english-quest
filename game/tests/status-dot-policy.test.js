import test from 'node:test';
import assert from 'node:assert/strict';
import {realGameData} from './helpers.js';
import {estimateEnemyDot} from '../../sim/balance.mjs';

test('検証用AIの敵DoT評価は味方が受ける強度ではなく敵向けデータを使う',()=>{
 const data=realGameData();
 const expected={poison:.08,toxic:.08,burn:.06,bleed:.08};
 for(const [id,value] of Object.entries(expected)){
  const effect=data.statusEffects.get(id);
  assert.ok(effect.value>value,id);
  const rate=.4,power=.25,maxHp=1000;
  const expectedBase=maxHp*value*2.4*rate;
  assert.ok(Math.abs(estimateEnemyDot(data,{maxHp},effect,rate)-expectedBase)<1e-9,id);
  assert.ok(Math.abs(estimateEnemyDot(data,{maxHp,boss:true},effect,rate,power)-expectedBase*.75*.65*1.25)<1e-9,id);
 }
 const legacy={id:'legacy-test',value:.05};
 assert.ok(Math.abs(estimateEnemyDot(data,{maxHp:1000},legacy,1)-120)<1e-9);
});
