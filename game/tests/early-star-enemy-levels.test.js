import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { measureSupply } from '../verification/monster-materials-v2/supply.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { levelBand } from '../js/encounter-stat-preview.js';
import { makeEnemy } from '../js/battle.js';
import { rollBattleLoot } from '../js/loot.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { worldDataForRun } from '../js/world-journey.js';
import { MemoryStorage, seededRng } from './helpers.js';

const live = (await loadLiveData()).previousEnemyRedesignWorld;
const supply = measureSupply(live);
const grassland = 'map1_grassland';
const eliteSeed = 2619514552;

function begin() {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(createNewGame(live, defaultPartySpecs(live)));
  startRun(live, session, { dungeonId: grassland, stoneId: '00', worldStoneId: 'map_stone_origin', seed: eliteSeed });
  session.updateRun(run => { run.enemyStatRevisions[1] = 2; });
  return { session, storage };
}

// Represents a run started with the published revisions before ★1 and ★2 were added.
function previousRun(run) {
  const old = structuredClone(run);
  delete old.enemyStatRevisions[1];
  delete old.enemyStatRevisions[2];
  return old;
}

test('川沿いの草原のエリートは新出発でLv8、出発済みではLv1。再読込でも能力を維持', () => {
  const fresh = begin();
  const old = begin();
  old.session.updateRun(run => { run.enemyStatRevisions = previousRun(run).enemyStatRevisions; });
  const first = startNextBattle(live, fresh.session);
  const earlier = startNextBattle(live, old.session);
  const [elite, previous] = [first, earlier].map(b => b.enemies.find(e => e.eliteId));
  assert.equal(elite.monsterId, 'slime');
  assert.equal(elite.lv, 8);
  assert.equal(previous.lv, 1);
  for (const key of ['hp', 'str', 'mag', 'def', 'res', 'spd', 'mp', 'skillProfile']) {
    assert.deepEqual(elite[key], previous[key], key);
  }
  assert.deepEqual(new GameSession({ storage: fresh.storage }).run.battle.enemies, first.enemies);
  assert.deepEqual(new GameSession({ storage: old.storage }).run.battle.enemies, earlier.enemies);
});

test('★1の全エリート候補と★2の全出現枠でLv帯に収まり、基礎能力・技・ドロップを引き継ぐ', () => {
  const { session } = begin();
  const run = session.run, game = session.game;
  const fresh = worldDataForRun(live, run);
  const previous = worldDataForRun(live, previousRun(run));
  const cases = new Map();
  for (const { id: site, star, foes, bountyFoes } of supply.filter(entry => entry.star <= 2)) {
    for (const counts of [foes, bountyFoes]) for (const [id, weight] of Object.entries(counts)) {
      if (weight > 0) cases.set(site + '/' + id, { site, id, star });
    }
  }
  const eligible = new Set();
  for (const [key, { site, id, star }] of cases) {
    const monster = live.monsters.get(id);
    const role = live.monsterMaterialDrops.drops.get(id).role;
    const opts = { dungeonId: site };
    if (star === 1 && monster.eliteEligible) eligible.add(id);
    for (const eliteId of monster.eliteEligible ? [null, 'elite'] : [null]) {
      const old = makeEnemy(previous, id, { ...opts, eliteId });
      const now = makeEnemy(fresh, id, { ...opts, eliteId });
      if (role === 'bounty') {
        for (const enemy of [old, now]) Object.assign(enemy, { bounty: true, boss: false });
      }
      const [min, max] = levelBand(star, eliteId ? 'strong' : role);
      assert.ok(now.lv >= min && now.lv <= max, key);
      if (star === 1 && !eliteId) assert.equal(now.lv, old.lv, key);
      for (const field of ['maxHp', 'maxMp', 'str', 'mag', 'def', 'res', 'spd', 'skillProfile', 'rewardProfile']) {
        // STEP6 explicitly shortened only this boss. All other stats still match
        // the pre-revision baseline, including the same roll of all reward types.
        const adoptedHp={1:{map1_old_road_knight:2100},2:{map2_catacombs_nox:4020}};
        const expected=field==='maxHp'?(adoptedHp[star]?.[id]??old[field]):old[field];
        assert.deepEqual(now[field], expected, key + '/' + field);
      }
      for (const seed of [17, 153, 2201]) {
        const roll = (data, enemy) => rollBattleLoot(data, structuredClone(game), site, 1, [enemy], seededRng(seed), { ruleSnapshot: run });
        const loot = roll(fresh, now);
        assert.deepEqual(loot, roll(previous, old), key);
        // 魔素は確率抽選。落ちた場合の地点★が従来通りであることを確認する。
        assert.ok(loot.materials.filter(m => m.id.startsWith('mana_star_')).every(m => m.id === `mana_star_${star}`), key);
        assert.ok(loot.gear.every(gear => fresh.equipment.get(gear.id)?.star === star), key);
      }
    }
  }
  assert.deepEqual(new Set(fresh.encounterStatsByStar.get(1).keys()), new Set([...eligible,'map1_old_road_knight']));
  const star2 = [...cases.values()].filter(entry => entry.star === 2);
  assert.equal(new Set(star2.map(e => e.site)).size, 6);
  assert.equal(star2.length, 40);
  assert.deepEqual(new Set(fresh.encounterStatsByStar.get(2).keys()), new Set(star2.map(e => e.id)));
});
