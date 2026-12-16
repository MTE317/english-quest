import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { withStar2EnemyStats } from '../verification/star2-enemy-stats/pilot.mjs';
import { measureSupply } from '../verification/monster-materials-v2/supply.mjs';
import { makeEncounter, makeWorldBountyOffer, floorRow } from '../js/encounter.js';
import { applyEnemyTacticsForRun, currentEnemyTacticsRevision } from '../js/enemy-tactics-rollout.js';
import { makeEnemy } from '../js/battle.js';
import { dropRefreshMaterialCandidates } from '../js/drop-refresh-materials.js';
import { dropRefreshRole } from '../js/drop-refresh.js';

const data = (await loadLiveData()).previousEnemyRedesignWorld;
const pilot = withStar2EnemyStats(data);
const rank2 = data.worldRoutes.nodes.filter(site => site.rank === 2);
const tactics = dungeonId => ({ dungeonId, enemyTacticsRevision: currentEnemyTacticsRevision });

test('★2の全6地点・全29種で出現★のLv帯を使い、行動・相性・ドロップ条件を維持', () => {
  assert.equal(rank2.length, 6);
  const seen = new Set(), sites = new Set();
  for (const row of measureSupply(data).filter(row => row.star === 2)) {
    const dungeonId = row.id;
    sites.add(dungeonId);
    for (const [id, weight] of Object.entries({ ...row.foes, ...row.bountyFoes })) {
      if (weight <= 0) continue;
      seen.add(id);
      const target = makeEnemy(pilot, id, { dungeonId });
      const original = makeEnemy(data, id, { dungeonId });
      const bounty = id === 'map2_bounty_gald' || id === 'map2_bounty_morvan';
      if (bounty) target.bounty = original.bounty = true;
      const role = dropRefreshRole(data, original);
      const [min, max] = { boss: [20, 20], midboss: [17, 19], bounty: [18, 20], strong: [18, 20] }[role] ?? [11, 17];
      assert.ok(target.lv >= min && target.lv <= max, id);
      assert.equal(target.star, 2);
      assert.ok(target.hp > original.hp, id);
      assert.ok(target.str > original.str && target.mag > original.mag, id);
      applyEnemyTacticsForRun(tactics(dungeonId), [target, original]);
      assert.deepEqual(target.skillProfile.skills, original.skillProfile.skills, id);
      for (const key of ['types', 'weak', 'resist', 'statusAffinity', 'rewardProfile', 'def', 'res', 'spd', 'mp']) {
        assert.deepEqual(target[key], original[key], id + ' ' + key);
      }
      assert.deepEqual(dropRefreshMaterialCandidates(pilot, id, 2, role), dropRefreshMaterialCandidates(data, id, 2, role));
    }
  }
  assert.equal(seen.size, 29);
  assert.deepEqual(sites, new Set(rank2.map(site => site.id)));
});

test('共有敵は★1では元のLvと能力、★2だけ変わる。エリートはLv18以上で既存倍率を使う', () => {
  const id = 'goblin', site = 'map2_white_quarry', low = 'map1_old_road';
  const stats = makeEnemy(pilot, id, { dungeonId: site });
  const elite = makeEnemy(pilot, id, { dungeonId: site, eliteId: 'elite' });
  assert.equal(stats.lv, 13);
  assert.equal(elite.lv, 18);
  assert.equal(elite.hp, Math.round(stats.hp * data.monsterElites.statMultipliers.hp));
  assert.equal(elite.skillProfile.level, 18);
  assert.deepEqual(makeEnemy(pilot, id, { dungeonId: low }), makeEnemy(data, id, { dungeonId: low }));
  assert.equal(makeEnemy(data, id, { dungeonId: site }).lv, 5);
  assert.equal(data.encounterStatsByStar, undefined);
});

test('固定戦・賞金首提示でも同じ★別能力を使い、編成と抽選順を維持', () => {
  const site = 'map2_old_catacombs';
  const catacombs = rank2.find(node => node.id === site);
  for (const [floor, fixed] of Object.entries(catacombs.fixedBattles)) {
    const enemies = makeEncounter(pilot, site, Number(floor), () => .1, { boss: true, season: 'spring' });
    assert.deepEqual(enemies.map(e => e.monsterId), fixed.enemies);
    assert.equal(enemies[0].lv, fixed.label === '中ボス' ? 17 : 20);
  }
  const bounty = catacombs.bounties[0];
  const make = world => makeWorldBountyOffer(world, site, floorRow(world, site, bounty.floors[0]), bounty, 'spring', () => .35);
  const old = make(data), next = make(pilot);
  assert.deepEqual(next.enemies.map(e => e.monsterId), old.enemies.map(e => e.monsterId));
  assert.equal(next.enemies[0].lv, 18);
  assert.deepEqual(next.displayOrder, old.displayOrder);
});
