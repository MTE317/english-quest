import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const runner=fileURLToPath(new URL('../verification/crafting-step10-supply/measure.mjs',import.meta.url));
test('crafting STEP10 conditional supply uses actual settlement and same-seed pair from empty stock',()=>{
  const raw=execFileSync(process.execPath,[runner,'--stars','1','--shard','0/10','--trials','1','--trips','3'],{encoding:'utf8'}).trim().split('\n').map(JSON.parse);
  const trips=raw.filter(r=>r.kind==='trip');
  assert.equal(raw[0].mode,'forced-win native settlement');
  assert.equal(raw.at(-1).totalTrips,6);
  assert.equal(trips.length,6);
  const none=trips.filter(r=>r.arm==='none'),search=trips.filter(r=>r.arm==='search');
  for(let i=0;i<3;i++){
    assert.equal(none[i].seed,search[i].seed);
    assert.equal(none[i].trip,i+1);
    assert.equal(none[i].search,false);
    assert.ok(none[i].battles>0&&none[i].gold>0);
    assert.ok(Object.keys(none[i].materials).length>0);
    if(!search[i].search){
      assert.deepEqual(none[i].materials,search[i].materials);
      assert.deepEqual(none[i].stock,search[i].stock);
    }
  }
  const end=raw.find(r=>r.kind==='checkpoint'&&r.arm==='none'&&r.trip===3);
  assert.equal(end.balance,end.initialGold+end.gold-end.goldCost);
  assert.ok(end.sale.revenue>=0);
  for(const [id,n] of Object.entries(end.sale.sold))assert.equal(end.stock[id]-n,end.sale.stock[id]??0);
});
