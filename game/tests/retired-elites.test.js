import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { makeEncounter, fieldEnemyHpRate } from '../js/encounter.js';
import { makeEnemy } from '../js/battle.js';
import { dropRefreshRole } from '../js/drop-refresh.js';

test('全公開地点の道中編成は元の種・能力・報酬区分を使い、強敵も通常敵も再抽選しない', async () => {
  const live = await loadLiveData(), run = {};
  pinEnemyStatPreview(live, run);
  const data = encounterStatsForRun(live, run);
  assert.equal(data.monsterElites, undefined);
  assert.equal(data.elitePrefixes, undefined);
  const sites = new Set(), roles = new Set();
  for (const row of data.dungeonFloors) {
    const formation = row.worldEncounter?.formation;
    if (!formation) continue;
    const { dungeonId } = row;
    sites.add(dungeonId);
    const rank = data.dungeons.get(dungeonId).rank;
    assert.equal(fieldEnemyHpRate(data,rank),1);
    for (const pattern of formation.patterns) {
      // 各候補を必ず選ばせ、旧オプションと最小乱数を渡しても変化しないことを検査。
      const only = { ...formation, counts: { [pattern.count]: 1 }, patterns: [pattern] };
      const rowOverride = { ...row, worldEncounter: { ...row.worldEncounter, formation: only } };
      let draws = 0;
      const enemies = makeEncounter(data, dungeonId, row.floor, () => { draws++; return 0; },
        { rowOverride, elites: true, maxElites: 1, season: 'all' });
      assert.equal(draws, 2, pattern.id); // 体数と編成のみ
      assert.deepEqual(enemies.map(e => e.monsterId), pattern.enemies);
      for (const e of enemies) {
        const base = makeEnemy(data, e.monsterId, { dungeonId });
        assert.ok(!e.eliteId);
        assert.equal(e.maxHp, Math.round(base.maxHp * fieldEnemyHpRate(data, rank)));
        for (const key of ['lv','str','mag','def','res','spd','actionCount'])
          assert.equal(e[key], base[key], pattern.id + '/' + key);
        const role = dropRefreshRole(data, e);
        assert.equal(role, dropRefreshRole(data, base));
        roles.add(role);
      }
    }
  }
  const published = data.worldRoutes.nodes.filter(n => !n.pending);
  assert.deepEqual(published.filter(n=>!n.sections.length).map(n=>n.id), ["map6_blizzard_gates", "map19_last_arena"]);
  assert.deepEqual(sites, new Set(published.filter(n=>n.sections.length).map(n => n.id)));
  assert.deepEqual(roles, new Set(['normal','strong']));
});
