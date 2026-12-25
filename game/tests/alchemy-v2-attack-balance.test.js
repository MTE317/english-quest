import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog} from '../js/alchemy-v2.js';
test('すべての公開★範囲で戦闘中の攻撃・能力強化・弱体調合品を廃止したままにする',()=>{
 for(let max=1;max<=12;max++){
   const {items,recipes}=alchemyCatalog(max);
   assert(items.every(item=>!['alchemy_attack','alchemy_buff','alchemy_debuff'].includes(item.effect)));
   assert(recipes.every(r=>!/(attack|buff|debuff)/.test(r.result)));
 }
});
