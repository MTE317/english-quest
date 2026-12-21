import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy } from '../js/battle.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { armorStarFactor, weaponStarFactor, installEarlyEncounterBalance } from '../js/early-encounter-balance.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const run = {};
pinEnemyStatPreview(data, run);
const current = encounterStatsForRun(data, run);
const previous = encounterStatsForRun(data, { enemyStatRevisions: { ...run.enemyStatRevisions, 1:3, 2:3, 3:5 } });

test('V10b の配置と行動数。レベル、MP、報酬、技、耐性と★4以降を維持する', () => {
  const counts = [];
  for (const { star, profiles, elites } of data.balance.early_encounter_balance) {
    const dungeonId = data.worldRoutes.nodes.find(n => n.rank === star && !n.pending).id;
    counts.push([Object.keys(profiles).length, Object.keys(elites).length]);
    for (const [eliteId, rows] of [[null, profiles], ['elite', elites]]) {
      for (const [id, stats] of Object.entries(rows)) {
        const options = { dungeonId, eliteId };
        const before = makeEnemy(previous, id, options), after = makeEnemy(current, id, options);
        for (const [key, value] of Object.entries(stats)) assert.equal(after[key], value, id + '/' + key);
        assert.equal(after.maxHp, stats.hp);
        for (const key of ['lv','mp','maxMp','skillProfile','rewardProfile','weak','resist','immune','statusAffinity']) {
          assert.deepEqual(after[key], before[key], id + '/' + key);
        }
        assert.equal(after.gearGapStar, star === 1 ? undefined : star);
        assert.equal(before.gearGapStar, undefined);
      }
    }
  }
  assert.deepEqual(counts, [[25,3],[29,2],[37,0]]);
  for (const star of [4,5,6,7]) {
    assert.equal(current.encounterStatsByStar.get(star), previous.encounterStatsByStar.get(star));
    assert.equal(current.encounterCombatByStar.has(star), false);
  }
});

test('同一IDの通常敵とエリート、および配置★を混同しない', () => {
  const enemy = (dungeonId, eliteId) => makeEnemy(current, 'goblin', { dungeonId, eliteId });
  assert.equal(enemy('map1_grassland', 'elite').hp, 2812);
  assert.equal(enemy('map2_old_catacombs', 'elite').hp, 4480);
  assert.equal(enemy('map1_grassland').actionCount, 1);
  assert.equal(enemy('map2_old_catacombs').actionCount, 1);
  const boss = makeEnemy(current, 'map2_pass_grondel', { dungeonId:'map2_stoneguard_pass' });
  assert.deepEqual([boss.hp,boss.str,boss.mag,boss.def,boss.res,boss.spd,boss.actionCount], [7229,990,544,72,40,71,3]);
});

test('出発時の能力版と戦闘中のエリートを保存・再開する', () => {
  for (const revision of [3,4]) {
    const storage = new MemoryStorage(), session = new GameSession({storage});
    session.startNew(createNewGame(data, defaultPartySpecs(data)));
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:37});
    assert.deepEqual([1,2,3].map(n => session.run.enemyStatRevisions[n]), [4,4,6]);
    if (revision === 3) session.updateRun(r => { r.enemyStatRevisions[1] = 3; });
    const restored = new GameSession({storage});
    const first = startNextBattle(data,restored).enemies.find(e => e.eliteId);
    assert.equal(first.monsterId, 'slime');
    assert.equal(first.actionCount, revision === 4 ? 2 : 1);
    assert.equal(first.maxHp, revision === 4 ? 2155 : makeEnemy(previous,'slime',{dungeonId:'map1_grassland',eliteId:'elite'}).maxHp);
    assert.deepEqual(new GameSession({storage}).run.battle.enemies.find(e => e.eliteId), first);
  }
});

test('武器、胴・頭・腕の不足を独立に補正。未装備は★1、上位装備の相殺なし', () => {
  assert.deepEqual([1,2,3,4,undefined].map(star => weaponStarFactor(star,1)), [1,.96,.12,.12,1]);
  assert.equal(weaponStarFactor(3,undefined), .12);
  assert.equal(weaponStarFactor(3,4), 1);
  assert.equal(armorStarFactor(3), 3);
  assert.equal(armorStarFactor(2,1,1,1), 1.05);
  assert.equal(armorStarFactor(3,2,4,3), 1.05 ** .6);
  assert.equal(armorStarFactor(3,1,3,3), 1.05 * (3/1.05) ** (1.2-1));
  assert.equal(armorStarFactor(4,1,1,1), 3);
  for (const star of [1,2,3,4,5]) {
    const enemy = makeEnemy(data, 'job_trial_v2_'+star, {boss:true,lv:star*10-5});
    assert.equal(enemy.gearGapStar, star > 1 ? star : undefined);
  }
});

test('不正な能力版や上書き項目を拒否する', () => {
  const balance = structuredClone(data.balance);
  const clean = { ...data, balance, encounterStatPreview: { ...data.encounterStatPreview,
    active: previousRevisions(), revisions: new Map([...data.encounterStatPreview.revisions].filter(([k])=>!data.encounterStatPreview.combat.has(k))) } };
  function previousRevisions() { return {...run.enemyStatRevisions, 1:3, 2:3, 3:5}; }
  balance.early_encounter_balance[0].elites.slime.mp = 50;
  assert.throws(() => installEarlyEncounterBalance(clean), /序盤の敵能力が不正/);
  balance.early_encounter_balance[0].baseRevision = 1;
  assert.throws(() => installEarlyEncounterBalance(clean), /序盤の敵能力版が不正/);
});

test('★1〜12の装備不足は2段階で頭打ち。範囲外は等倍', () => {
  for (let star=1; star<=12; star++) {
    for (let gear=1; gear<=12; gear++) {
      const gap = Math.max(0,Math.min(2,star-gear));
      assert.equal(weaponStarFactor(star,gear), [1,.96,.12][gap]);
      assert.equal(armorStarFactor(star,gear,gear,gear), [1,1.05,3][gap]);
    }
  }
  for (const star of [undefined,null,0,2.5,13]) {
    assert.equal(weaponStarFactor(star,1),1);
    assert.equal(armorStarFactor(star),1);
  }
});

test('出発時に装備差の適用範囲を固定し、従来の★2〜3と旧遠征の★4以降を維持する', () => {
  const old = encounterStatsForRun(data,{enemyStatRevisions:run.enemyStatRevisions});
  for (const [star,rows] of current.encounterStatsByStar) {
    const dungeonId = data.worldRoutes.nodes.find(n=>n.rank===star && !n.pending).id;
    for (const id of rows.keys()) {
      const before = makeEnemy(old,id,{dungeonId});
      const after = makeEnemy(current,id,{dungeonId});
      assert.equal(before.gearGapStar, [2,3].includes(star) ? star : undefined);
      assert.equal(after.gearGapStar, star>1 ? star : undefined);
      if (star>=4) delete after.gearGapStar;
      assert.deepEqual(after,before);
    }
  }
});

test('未配置の★8〜12もダンジョンの配置★と闘技場の階級を参照する', () => {
  for (let rank=8; rank<=12; rank++) {
    const dungeons = new Map(data.dungeons);
    dungeons.set('future',{...dungeons.get('map1_grassland'),rank});
    const monsters = new Map(data.monsters);
    monsters.set('trial',{...monsters.get('job_trial_v2_5'),rank});
    const sample={...current,dungeons,monsters};
    assert.equal(makeEnemy(sample,'slime',{dungeonId:'future'}).gearGapStar,rank);
    assert.equal(makeEnemy(sample,'trial',{boss:true}).gearGapStar,rank);
    assert.equal(makeEnemy(sample,'slime').gearGapStar,undefined);
  }
});

test('★4へ出発し、戦闘前と戦闘中に再読込しても装備差の適用状態を維持する', () => {
  for (const legacy of [false,true]) {
    const storage = new MemoryStorage();
    const session = new GameSession({storage});
    const game = createNewGame(data,defaultPartySpecs(data));
    game.worldJourney.stones.push('map_stone_4');
    game.worldJourney.visited.push('28');
    session.startNew(game);
    startRun(data,session,{dungeonId:'map4_ash_foothills',worldStoneId:'map_stone_4',stoneId:'00',seed:37});
    if (legacy) session.updateRun(r=>{ delete r.gearGapVersion; });
    const battle = startNextBattle(data,new GameSession({storage}));
    assert.ok(battle.enemies.length);
    for (const e of battle.enemies) assert.equal(e.gearGapStar, legacy ? undefined : 4);
    assert.deepEqual(new GameSession({storage}).run.battle.enemies,battle.enemies);
  }
});
