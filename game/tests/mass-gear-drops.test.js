import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { gearDropCount, isStrongGearEnemy, GEAR_SLOT_PROFILES, STRONG_RARITY_WEIGHTS, gearDropPool, pickGearDefinition, gearDropProfile, DUNGEON_GEAR_PROFILES } from '../js/gear-drop-rules.js';
import { rollBattleLoot, rollGearDrop } from '../js/loot.js';
import { makeEnemy } from '../js/battle.js';
import { seededRng } from '../js/dungeon.js';
import { lootGearGroups } from '../js/ui/victory-view.js';

test('敵1体単位で通常0～1個、強敵1～3個。期待値は旧設定の1/3', () => {
  for (const e of [{}, { eliteId: 'elite' }, { boss: true }, { bounty: true }, { rewardProfile: { role: 'midboss' } }]) {
    const strong = isStrongGearEnemy(e);
    assert.equal(gearDropCount(e, () => 0), strong ? 1 : 0);
    assert.equal(gearDropCount(e, () => .999999), strong ? 3 : 1);
    const counts = Array.from({length: 12}, (_, i) => gearDropCount(e, () => (i + .5) / 12));
    assert.deepEqual(counts, strong ? [1, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3]
      : [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    assert.equal(counts.reduce((sum, n) => sum + n, 0) / 12, (strong ? 6.5 : 2.5) / 3);
  }
  assert.equal(Object.values(STRONG_RARITY_WEIGHTS).reduce((a,b)=>a+b,0),100);
  for (const p of Object.values(GEAR_SLOT_PROFILES)) assert.equal(Object.values(p).reduce((a,b)=>a+b,0),100);
  for (let map=1;map<=5;map++) {
    const rows=Object.entries(DUNGEON_GEAR_PROFILES).filter(([id])=>id.startsWith('map'+map+'_'));
    assert.equal(rows.length,9);
    for(const kind of ['weapon','armor','other']) assert.equal(rows.filter(([,v])=>v===kind).length,3);
  }
});
const data = realGameData();
test('混成戦は通常敵2体＋ボスの個数を合算し、固有装備は別枠', () => {
  const dungeonId='mossy_cave', dg=data.dungeons.get(dungeonId);
  const normal=makeEnemy(data,'slime',{lv:1});
  const boss=makeEnemy(data,dg.bossId,{lv:5,boss:true});
  const loot=rollBattleLoot(data,{party:[],nextUid:1},dungeonId,1,[normal,normal,boss],()=>0);
  const gear=loot.gear.filter(g=>!data.equipment.get(g.id).unique);
  assert.equal(gear.length,1);
  assert.ok(gear.every(g=>data.equipment.get(g.id).star===dg.rank));
  assert.equal(new Set(loot.gear.map(g=>g.uid)).size,loot.gear.length);
});
test('カテゴリーの登録数によらず部位を抽選し、全★に候補がある', () => {
  for(let star=1;star<=12;star++) {
    const pool=gearDropPool(data,star);
    for(const slot of ['weapon','armor','shield','cloak','accessory']) assert.ok(pool[slot].length>0,slot+' ★'+star);
    assert.equal(new Set(pool.weapon.map(d=>d.kind)).size,16);
    assert.equal(new Set(pool.shield.map(d=>d.kind)).size,3);
  }
  const pool=gearDropPool(data,1);
  assert.equal(pickGearDefinition(data,pool,gearDropProfile('map1_grassland'),()=>.75).slot,'shield');
});
test('高品質テーブルは通常よりエピック以上が多い（固定シード）', () => {
  const rng=seededRng({rng:12345});
  const game={party:[],nextUid:1};
  const high=new Set(['epic','legendary','artifact','origin']);
  const rate=strong=>Array.from({length:2000},()=>rollGearDrop(data,game,'mossy_cave',1,rng,{strong}))
    .filter(g=>high.has(g.rarity)).length/2000;
  const normal=rate(false),strong=rate(true);
  assert.ok(normal>.08 && normal<.17,String(normal));
  assert.ok(strong>.29 && strong<.42,String(strong));
});
test('表示は高品質順で全品質を並べ、元配列を変更しない', () => {
  const gear=[{uid:1,rarity:'common'},{uid:2,rarity:'origin'},{uid:3,rarity:'rare'},{uid:4,rarity:'unique'},{uid:5,rarity:'common'}];
  const before=structuredClone(gear),groups=lootGearGroups(gear);
  assert.deepEqual(groups.map(g=>g.rarity),['origin','rare','common','unique']);
  assert.equal(groups.find(group => group.rarity === 'common').items.length,2);
  assert.deepEqual(gear,before);
});
