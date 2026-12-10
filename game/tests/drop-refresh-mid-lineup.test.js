import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLineup, buildLineupAuditData } from '../verification/drop-refresh/lineup-audit.mjs';
import { dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { definitionForInstance } from '../js/individual-equipment.js';

const data=buildLineupAuditData();
const audit=auditLineup(data);
const newItems=(star,row)=>row.items.filter(d=>d.id.startsWith(`dr${star}_`));

test('★3と★4の不足26点を補い、標準品と用途を分ける',()=>{
  for(const [star,expected] of [[3,12],[4,14]]){
    const s=audit.stars.find(r=>r.star===star);
    assert.equal(s.targetShort,0);
    assert.equal(s.minimumGroups,33);
    let found=0;
    for(const row of s.rows){
      const tail=newItems(star,row);
      if(!tail.length)continue;
      const standard=row.items[0];
      for(const d of tail){
        found++;
        assert.ok(d.icon,d.id);
        assert.ok(d.element||Object.keys(d.fixed).length,d.id);
        assert.ok(Object.keys(standard.base).some(k=>d.base[k]<standard.base[k]),d.id);
        assert.ok(Object.keys(standard.base).every(k=>d.base[k]<=standard.base[k]),d.id);
      }
    }
    assert.equal(found,expected);
  }
});

test('追加26品を実ドロップで引き、6枠・固定と付加属性を維持する',()=>{
  for(const star of [3,4])for(const row of dropRefreshPool(data,star)){
    for(const [i,d] of row.defs.entries()){
      if(!d.id.startsWith(`dr${star}_`))continue;
      const draws=[0,0,(i+.5)/row.defs.length,.999999];
      const [gear]=rollDropRefreshGearSet(data,{}, {monsterId:'slime'},star,()=>draws.shift()??.37,
        leaf=>leaf===row?1:0,true);
      assert.equal(gear.id,d.id);
      assert.equal(gear.rarity,'origin');
      assert.equal(Object.keys(gear.affixes).length,6);
      const resolved=definitionForInstance(data,gear);
      assert.equal(resolved.star,star);
      assert.equal(resolved.unique,false);
      assert.deepEqual(resolved.intrinsicEffects,d.intrinsicEffects);
      for(const id of resolved.excludedCommonIds)assert.ok(!Object.hasOwn(gear.affixes,id),d.id+':'+id);
    }
  }
});
