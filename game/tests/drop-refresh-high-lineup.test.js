import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLineup, buildLineupAuditData } from '../verification/drop-refresh/lineup-audit.mjs';
import { definitionForInstance } from '../js/individual-equipment.js';
import { dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
const data=buildLineupAuditData();
const completed=[[5,28],[6,33],[7,53]];

test('追加した高★の通常品は、標準品より基礎値を下げ、用途別の固定効果を持つ',()=>{
  const audit=auditLineup(data);
  for(const [star,expected] of completed){
    const s=audit.stars.find(r=>r.star===star);
    assert.equal(s.targetShort,0);
    assert.deepEqual(s.rows.flatMap(r=>r.dominance),[]);
    assert.equal(s.minimumGroups,33);
    let found=0;
    for(const row of s.rows)for(const d of row.items.filter(d=>d.id.startsWith(`dr${star}_`))){
      found++;
      const standard=row.items[0];
      assert.ok(d.icon,d.id);
      assert.ok(d.element||Object.keys(d.fixed).length,d.id);
      assert.ok(Object.keys(standard.base).some(k=>d.base[k]<standard.base[k]),d.id);
      assert.ok(Object.keys(standard.base).every(k=>d.base[k]<=standard.base[k]),d.id);
    }
    assert.equal(found,expected);
  }
});

test('追加した高★候補の個体が、同★の実ドロップで6枠・固定効果とともに出る',()=>{
  for(const [star] of completed)for(const row of dropRefreshPool(data,star))for(const [i,d] of row.defs.entries()){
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
});
