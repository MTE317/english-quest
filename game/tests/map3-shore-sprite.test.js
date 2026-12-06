import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

const newIds=new Set(['shore_kail','coral_momu','coral_cerula','glint_lira','tide_nera','rime_syl'].map(id=>'map3_'+id));

test('MAP3序盤4地点のすべての通常敵に透過48px画像。新規6種は他地点の再登場でも同じIDの絵になる',()=>{
  const {worldRoutes}=loadData({worldLayout:'map5'});
  const nodes=worldRoutes.nodes.filter(n=>n.region===3);
  const shore=new Set(['19','20','21','22']);
  const seen=new Set();
  let newPlacements=0;
  for(const node of nodes) {
    const normalIds=new Set(node.sections.flatMap(s=>s.pool));
    for(const id of normalIds) {
      if(shore.has(node.key)) assert.ok(enemySpriteUrl(node.id,id),node.key+':'+id);
      if(!newIds.has(id))continue;
      newPlacements++;
      const url=enemySpriteUrl(node.id,id);
      assert.ok(url?.endsWith('/'+id+'.png'),node.key+':'+id);
      const png=readFileSync(new URL(url));
      assert.equal(png.subarray(1,4).toString(),'PNG');
      assert.equal(png.readUInt32BE(16),48);
      assert.equal(png.readUInt32BE(20),48);
      assert.equal(png[25],6,'RGBA');
      assert.equal(enemySpriteUrl('region1_e',id),undefined);
      seen.add(id);
    }
  }
  assert.equal(newPlacements,11);
  assert.deepEqual(seen,newIds);
});
