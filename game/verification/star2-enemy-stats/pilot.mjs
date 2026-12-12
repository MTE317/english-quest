import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measureSupply } from '../monster-materials-v2/supply.mjs';

export function withStar2EnemyStats(data) {
  const authoring = JSON.parse(readFileSync(new URL('./profiles.json', import.meta.url), 'utf8'));
  const roster = new Set();
  for (const { foes, bountyFoes } of measureSupply(data).filter(row => row.star === 2)) {
    for (const counts of [foes, bountyFoes]) {
      for (const [id, weight] of Object.entries(counts)) if (weight > 0) roster.add(id);
    }
  }
  const profiles = new Map(Object.entries(authoring[2]));
  assert.deepEqual(new Set(profiles.keys()), roster, '★2の全出現枠');
  for (const [id, stats] of profiles) {
    assert.deepEqual(Object.keys(stats).sort(), Object.keys(data.monsters.get(id).fixedStats).sort(), id);
    assert.ok(Object.values(stats).every(n => Number.isSafeInteger(n) && n > 0), id);
    const role = data.monsterMaterialDrops.drops.get(id).role;
    const [min, max] = { regionalBoss: [20, 20], optionalBoss: [20, 20], midboss: [17, 19],
      bounty: [18, 20], strong: [18, 20] }[role] ?? [11, 17];
    assert.ok(stats.level >= min && stats.level <= max, id);
  }
  // The independent ★2 comparison must not inherit published ★3–7 pins.
  return { ...data, encounterStatPreview: undefined, encounterStatsByStar: new Map([[2, profiles]]) };
}
