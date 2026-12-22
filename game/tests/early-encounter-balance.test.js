import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeEnemy, createBattle, collectBattleHits, nextTurn, prepareQuizAction, setPending, resolvePending } from '../js/battle.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { armorStarFactor, weaponStarFactor, installEarlyEncounterBalance } from '../js/early-encounter-balance.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const run = {};
pinEnemyStatPreview(data, run);
const current = encounterStatsForRun(data, run);
const preAdjustment = {1:4,2:4,3:6,4:3,5:4,6:5,7:5};
const prior = encounterStatsForRun(data, {gearGapVersion:1, enemyStatRevisions:preAdjustment});
const pre790 = {1:4, 2:4, 3:6, 4:2, 5:3, 6:3, 7:3};
const v10b = encounterStatsForRun(data, {enemyStatRevisions:pre790});
const beforeLate = encounterStatsForRun(data, {gearGapVersion:1, enemyStatRevisions:pre790});
const original = {...pre790, 1:3, 2:3, 3:5};
const previous = encounterStatsForRun(data, {enemyStatRevisions:original});

test('V10b の配置と行動数。レベル、MP、報酬、技、耐性と★4以降を維持する', () => {
  const counts = [];
  for (const { star, profiles, elites } of data.balance.early_encounter_balance) {
    const dungeonId = data.worldRoutes.nodes.find(n => n.rank === star && !n.pending).id;
    counts.push([Object.keys(profiles).length, Object.keys(elites).length]);
    for (const [eliteId, rows] of [[null, profiles], ['elite', elites]]) {
      for (const [id, stats] of Object.entries(rows)) {
        const options = { dungeonId, eliteId };
        const before = makeEnemy(previous, id, options), after = makeEnemy(v10b, id, options);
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
    assert.equal(v10b.encounterStatsByStar.get(star), previous.encounterStatsByStar.get(star));
    assert.equal(v10b.encounterCombatByStar.has(star), false);
  }
});

test('同一IDの通常敵とエリート、および配置★を混同しない', () => {
  const enemy = (dungeonId, eliteId) => makeEnemy(current, 'goblin', { dungeonId, eliteId });
  assert.equal(enemy('map1_grassland', 'elite').hp, 3374);
  assert.equal(enemy('map2_old_catacombs', 'elite').hp, 7526);
  assert.equal(enemy('map1_grassland').actionCount, 1);
  assert.equal(enemy('map2_old_catacombs').actionCount, 1);
  assert.equal(makeEnemy(prior, 'goblin', { dungeonId:'map1_grassland', eliteId:'elite' }).hp, 2812);
  assert.equal(makeEnemy(prior, 'goblin', { dungeonId:'map2_old_catacombs', eliteId:'elite' }).hp, 4480);
  const boss = makeEnemy(current, 'map2_pass_grondel', { dungeonId:'map2_stoneguard_pass' });
  assert.deepEqual([boss.hp,boss.str,boss.mag,boss.def,boss.res,boss.spd,boss.actionCount], [7229,990,544,72,40,71,3]);
});

test('出発時の能力版と戦闘中のエリートを保存・再開する', () => {
  for (const revision of [3,4,5]) {
    const storage = new MemoryStorage(), session = new GameSession({storage});
    session.startNew(createNewGame(data, defaultPartySpecs(data)));
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:37});
    assert.deepEqual([1,2,3].map(n => session.run.enemyStatRevisions[n]), [5,5,7]);
    if (revision < 5) session.updateRun(r => { r.enemyStatRevisions[1] = revision; });
    const restored = new GameSession({storage});
    const first = startNextBattle(data,restored).enemies.find(e => e.eliteId);
    assert.equal(first.monsterId, 'slime');
    assert.equal(first.actionCount, revision >= 4 ? 2 : 1);
    const expectedHp = {
      3: makeEnemy(previous,'slime',{dungeonId:'map1_grassland',eliteId:'elite'}).maxHp,
      4: 2155,
      5: current.encounterCombatByStar.get(1).eliteStats.get('slime').hp,
    };
    assert.equal(first.maxHp, expectedHp[revision]);
    assert.deepEqual(new GameSession({storage}).run.battle.enemies.find(e => e.eliteId), first);
  }
});

test('武器、胴・頭・腕の不足を独立に補正。未装備は★1、上位装備の相殺なし', () => {
  assert.deepEqual([1,2,3,4,undefined].map(star => weaponStarFactor(star,1)), [1,.96,.02,.02,1]);
  assert.equal(weaponStarFactor(3,undefined), .02);
  assert.equal(weaponStarFactor(3,4), 1);
  assert.equal(armorStarFactor(3), 4.5);
  assert.equal(armorStarFactor(2,1,1,1), 1.05);
  assert.equal(armorStarFactor(3,2,4,3), 1.05 ** .6);
  assert.equal(armorStarFactor(3,1,3,3), 1.05 * (3/1.05) ** (1.2-1));
  assert.equal(armorStarFactor(4,1,1,1), 4.5);
  for (const star of [1,2,3,4,5]) {
    const enemy = makeEnemy(data, 'job_trial_v2_'+star, {boss:true,lv:star*10-5});
    assert.equal(enemy.gearGapStar, star > 1 ? star : undefined);
  }
});

test('防具3部位がすべて2★不足したときだけ最大補正。1部位でも更新すれば従来の補間に戻る', () => {
  for (const body of [1,2,3]) for (const head of [1,2,3]) for (const arm of [1,2,3]) {
    const gap = (3*(3-body) + (3-head) + (3-arm)) / 5;
    const previous = gap <= 1 ? 1.05 ** gap : 1.05 * (3/1.05) ** (gap-1);
    assert.equal(armorStarFactor(3,body,head,arm), gap === 2 ? 4.5 : previous);
  }
});

test('闘技場の実戦で★1装備の通常攻撃と被弾に不足補正をそれぞれ1回適用', () => {
  function exchange(star) {
    const game = createNewGame(data, defaultPartySpecs(data));
    game.party.length = 1;
    game.party[0].lv = 30;
    const foe = makeEnemy(data,'job_trial_v2_3',{boss:true,lv:25});
    // 同じ能力・相性・攻撃順で、補正が参照する階級だけを変える。
    foe.gearGapStar = star;
    const b = createBattle(data,game,{enemies:[foe],seed:11,firstBattle:true});
    b.round = 1;
    b.queue = [{side:'ally',i:0},{side:'enemy',i:0},{side:'ally',i:0}];
    const hits = collectBattleHits(b,()=>{
      nextTurn(data,game,b);
      prepareQuizAction(data,game,b);
      setPending(b,{type:'attack',target:0},{wordId:'test'});
      resolvePending(data,game,b,true);
      nextTurn(data,game,b);
    });
    assert.deepEqual(hits.map(h=>h.target.side),['enemy','ally']);
    return hits.map(h=>h.damage);
  }
  const [outgoing,incoming] = exchange(1);
  assert.ok(outgoing > 100 && incoming > 100);
  for (const [star,weapon,armor] of [[2,.96,1.05],[3,.02,4.5],[4,.02,4.5]]) {
    const [dealt,taken] = exchange(star);
    assert.ok(Math.abs(dealt - outgoing*weapon) <= 1);
    assert.ok(Math.abs(taken - incoming*armor) <= (1+armor)/2);
  }
});

test('不正な能力版や上書き項目を拒否する', () => {
  const balance = structuredClone(data.balance);
  const clean = { ...data, balance, encounterStatPreview: { ...data.encounterStatPreview,
    active: original, revisions: new Map([...data.encounterStatPreview.revisions].filter(([k])=>!data.encounterStatPreview.combat.has(k))) } };
  const late = balance.late_encounter_balance[0].profiles;
  const id = Object.keys(late)[0], row = late[id];
  delete late[id];
  assert.throws(() => installEarlyEncounterBalance(clean), /不足/);
  late[id] = row;
  balance.early_encounter_balance[0].elites.slime.mp = 50;
  assert.throws(() => installEarlyEncounterBalance(clean), /配置別の敵能力が不正/);
  balance.early_encounter_balance[0].baseRevision = 1;
  assert.throws(() => installEarlyEncounterBalance(clean), /配置別の敵能力版が不正/);
});

test('★1〜12の装備不足は2段階で頭打ち。範囲外は等倍', () => {
  for (let star=1; star<=12; star++) {
    for (let gear=1; gear<=12; gear++) {
      const gap = Math.max(0,Math.min(2,star-gear));
      assert.equal(weaponStarFactor(star,gear), [1,.96,.02][gap]);
      assert.equal(armorStarFactor(star,gear,gear,gear), [1,1.05,4.5][gap]);
    }
  }
  for (const star of [undefined,null,0,2.5,13]) {
    assert.equal(weaponStarFactor(star,1),1);
    assert.equal(armorStarFactor(star),1);
  }
});

test('出発時に装備差の適用範囲を固定し、従来の★2〜3と旧遠征の★4以降を維持する', () => {
  const old = v10b;
  for (const [star,rows] of beforeLate.encounterStatsByStar) {
    const dungeonId = data.worldRoutes.nodes.find(n=>n.rank===star && !n.pending).id;
    for (const id of rows.keys()) {
      const before = makeEnemy(old,id,{dungeonId});
      const after = makeEnemy(beforeLate,id,{dungeonId});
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
  for (const version of [0,1,2]) {
    const storage = new MemoryStorage();
    const session = new GameSession({storage});
    const game = createNewGame(data,defaultPartySpecs(data));
    game.worldJourney.stones.push('map_stone_4');
    game.worldJourney.visited.push('28');
    session.startNew(game);
    startRun(data,session,{dungeonId:'map4_ash_foothills',worldStoneId:'map_stone_4',stoneId:'00',seed:37});
    if (version<2) session.updateRun(r=>{
      r.enemyStatRevisions = {...pre790};
      if (version===0) delete r.gearGapVersion;
    });
    const battle = startNextBattle(data,new GameSession({storage}));
    assert.ok(battle.enemies.length);
    for (const e of battle.enemies) {
      assert.equal(e.gearGapStar, version===0 ? undefined : 4);
      const expected = makeEnemy(version===2 ? current : beforeLate,e.monsterId,{dungeonId:'map4_ash_foothills'});
      assert.equal(e.maxHp,expected.maxHp);
      assert.equal(e.actionCount,expected.actionCount);
    }
    assert.deepEqual(new GameSession({storage}).run.battle.enemies,battle.enemies);
  }
});

test('#792時点の★4〜7の全154配置でLv・MP・技・報酬・相性・装備差を維持する', () => {
  for (const star of [1,2,3]) {
    assert.equal(prior.encounterStatsByStar.get(star),beforeLate.encounterStatsByStar.get(star));
    assert.equal(prior.encounterCombatByStar.get(star),beforeLate.encounterCombatByStar.get(star));
  }
  const counts = [];
  for (const {star,profiles} of data.balance.late_encounter_balance) {
    const changes = data.balance.late_encounter_updates.find(row => row.star === star && row.revision === preAdjustment[star])?.profiles ?? {};
    const rows = beforeLate.encounterStatsByStar.get(star);
    assert.deepEqual(new Set(Object.keys(profiles)),new Set(rows.keys()));
    counts.push(rows.size);
    const dungeonId = data.worldRoutes.nodes.find(n=>n.rank===star && !n.pending).id;
    for (const [id,stats] of Object.entries({...profiles,...changes})) {
      const before = makeEnemy(beforeLate,id,{dungeonId});
      const after = makeEnemy(prior,id,{dungeonId});
      assert.equal(after.maxHp,stats.hp);
      for (const [k,v] of Object.entries(stats)) assert.equal(after[k],v,id+'/'+k);
      for (const k of ['lv','mp','maxMp','skillProfile','rewardProfile','weak','resist','strongWeak',
        'immune','statusAffinity','types','gearGapStar','attackElement']) assert.deepEqual(after[k],before[k],id+'/'+k);
    }
  }
  assert.deepEqual(counts,[45,63,33,13]);
  for (let rank=1; rank<=5; rank++) {
    const id = 'job_trial_v2_'+rank;
    assert.deepEqual(makeEnemy(prior,id),makeEnemy(beforeLate,id));
  }
});

test('同★・1★差の配置改訂は新しい遠征だけに適用し、通常個体とエリートの能力を独立に継承する', () => {
  assert.deepEqual(run.enemyStatRevisions,{1:5,2:5,3:7,4:4,5:5,6:6,7:6});
  for (const tier of [1,2,3,4,5]) {
    const id = 'job_trial_v2_' + tier;
    assert.deepEqual(makeEnemy(current,id),makeEnemy(prior,id));
  }
  for (const [star, rows] of prior.encounterStatsByStar) {
    const change = data.balance.late_encounter_updates.find(x =>
      x.star === star && x.baseRevision === preAdjustment[star]);
    assert.equal(change.revision, run.enemyStatRevisions[star]);
    assert.equal(Object.keys(change.elites).length, star === 1 ? 3 : star === 2 ? 2 : 0);
    for (const id of Object.keys(change.profiles)) {
      assert.notEqual(data.monsterMaterialDrops.drops.get(id)?.role, 'normal', id);
    }
    const dungeonId = data.worldRoutes.nodes.find(n => n.rank === star && !n.pending).id;
    for (const id of rows.keys()) {
      for (const eliteId of data.monsters.get(id).eliteEligible ? [null, 'elite'] : [null]) {
        const before = makeEnemy(prior, id, {dungeonId, eliteId});
        const after = makeEnemy(current, id, {dungeonId, eliteId});
        const patch = (eliteId ? change.elites : change.profiles)[id];
        const expected = structuredClone(before);
        if (patch) {
          for (const k of ['hp','str','mag']) {
            expected[k] = patch[k];
            if (!eliteId) expected.baseStats[k] = patch[k];
          }
          expected.maxHp = expected.hp;
        }
        assert.deepEqual(after, expected, [star, id, eliteId].join('/'));
      }
    }
  }
});
