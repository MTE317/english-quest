import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog} from '../../js/alchemy-v2.js';
import {resistanceRecipeFits,focus} from './campaign-policy.mjs';

test('ward procurement matches published recipe IDs, not translated effect labels',()=>{
 const rows=alchemyCatalog(7).items;
 const find=id=>rows.find(it=>it.id===id);
 for(const [id,group] of [['sres_dot_1','dot'],['sres_limit_7','limit'],['sres_lock_6','lock'],['sres_weak_7','weak']]){
  const it=find(id);
  assert(!it.valueText.startsWith(group+':'));
  assert(resistanceRecipeFits(it,group));
  assert(!resistanceRecipeFits(it,'missing'));
 }
 assert.deepEqual(focus.map5_sector_zero,['dark','weak']);
 assert(!resistanceRecipeFits(find('eres_dark_7'),'weak'));
});
