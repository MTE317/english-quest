import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { catalogMonsters } from '../js/monster-catalog.js';
import { catalogEnemyProfiles } from '../js/monster-catalog-details.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { makeEncounter } from '../js/encounter.js';
import { elementMul, enemyStatusChance, makeEnemy } from '../js/battle.js';
import { seededRng } from './helpers.js';

const data = await loadLiveData();
test('公開245種で属性の重複・無属性の補正がなく、状態異常の大弱点は付与率に反映される', () => {
  const catalog = catalogMonsters(data);
  assert.equal(catalog.length, 245);
  const counts = [0, 0, 0, 0];
  for (const monster of catalog) {
    const e = makeEnemy(data, monster.id);
    const elements = [...e.weak, ...e.resist, ...e.strongWeak, ...e.immune];
    assert.equal(new Set(elements).size, elements.length, monster.id);
    assert.ok(elements.every(id => data.elements.has(id) && id !== 'none'), monster.id);
    assert.equal(elementMul(data, e, 'none'), 1);
    for (const id of e.strongWeak) assert.equal(elementMul(data, e, id), 2);
    for (const id of e.immune) assert.equal(elementMul(data, e, id), 0);
    for (const [id, tier] of Object.entries(e.statusAffinity)) {
      assert.ok(data.statusEffects.has(id) && ['★','◎','〇','△','×'].includes(tier), monster.id);
      if (tier === '★') {
        const base = {...e, statusAffinity:{[id]:'〇'}};
        const normal = enemyStatusChance(data, base, 1, id, .1);
        assert.ok(normal > 0, monster.id);
        assert.equal(enemyStatusChance(data, e, 1, id, .1), 2 * normal, monster.id);
      }
      if (tier === '×') assert.equal(enemyStatusChance(data, e, 1, id, .1), 0);
    }
    const status = Object.values(e.statusAffinity);
    if (e.strongWeak.length) counts[0]++;
    if (e.immune.length) counts[1]++;
    if (status.includes('★')) counts[2]++;
    if (status.includes('×')) counts[3]++;
  }
  assert.deepEqual(counts, [69, 69, 60, 134]);
});

test('レグナード・カエロス・アズラヴェルの個別調整と大弱点を両立する', () => {
  const rate = (monsterId, id) => elementMul(data, makeEnemy(data, monsterId), id);
  assert.equal(rate('job_trial_v2_5', 'pierce'), 1);
  assert.equal(rate('job_trial_v2_5', 'blunt'), 1);
  assert.equal(rate('job_trial_v2_5', 'water'), 2);
  assert.equal(rate('map4_canopy_caeloth', 'slash'), 1);
  assert.equal(rate('map4_canopy_caeloth', 'ice'), 2);
  assert.equal(rate('map5_null_azravel', 'slash'), 1.5);
  assert.equal(rate('map5_null_azravel', 'fire'), 2);
});

test('★1〜7の配置先別に通常戦の実HPと図鑑のHPを一致させる', () => {
  const pin = {};
  pinEnemyStatPreview(data, pin);
  const live = encounterStatsForRun(data, pin);
  const stars = new Set();
  for (const node of live.worldRoutes.nodes) {
    for (const section of node.sections) {
      const floor = section.floorNumbers.find(n => !node.fixedBattles[n]);
      if (floor == null) continue;
      const site = {id:node.id, star:node.rank, floors:[floor]};
      for (const e of makeEncounter(live, node.id, floor, seededRng(45))) {
        const raw = makeEnemy(live, e.monsterId, {dungeonId:node.id});
        const profile = catalogEnemyProfiles(data, data.monsters.get(e.monsterId), site)[0];
        assert.equal(e.maxHp, node.rank >= 5 ? Math.round(raw.maxHp * .92) : raw.maxHp);
        assert.equal(profile.enemy.maxHp, e.maxHp, e.monsterId);
        stars.add(node.rank);
      }
    }
  }
  assert.equal(stars.size, 7);
});
