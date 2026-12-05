import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, chooseWorldExit, returnToTown } from '../js/dungeon.js';

const world = realGameData({ world: true });
const legacy = realGameData();
const party = ['warrior', 'knight', 'white_mage', 'black_mage', 'thief', 'bard']
  .map(job => ({ name: job, job, icon: 'human_01' }));

function fixture(data, dungeonId = 'world_a') {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const game = createNewGame(data, party);
  game.cleared.windward_plain = 1;
  session.startNew(game);
  startRun(data, session, { dungeonId, stoneId: '00', quizState: { asked: 0 }, seed: 37 });
  return { session, storage };
}

function win(data, session) {
  startNextBattle(data, session);
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  session.run.battle.result = 'win';
  afterBattle(data, session);
}

function flee(data, session) {
  session.run.battle.result = 'fled';
  return afterBattle(data, session);
}

test('2戦目の逃走は進行・報酬・踏破を増やさず、再読込後も2戦目で敵を再抽選する', () => {
  let { session, storage } = fixture(world);
  win(world, session);
  assert.equal(session.run.floor, 2);
  const before = structuredClone({ earned: session.run.earned, backpack: session.run.backpack,
    gold: session.game.gold, rankPoints: session.game.rankPoints,
    growth: session.game.party.map(({ xp, ap }) => ({ xp, ap })), map: session.game.worldJourney });
  const formations = new Set();
  for (let attempt = 0; attempt < 12; attempt++) {
    const rng = session.run.rng;
    startNextBattle(world, session);
    const enemies = session.run.battle.enemies;
    formations.add(enemies.map(enemy => enemy.monsterId).join(','));
    assert.notEqual(session.run.rng, rng);
    assert.ok(enemies.every(enemy => enemy.hp === enemy.maxHp && enemy.mp === enemy.maxMp));
    assert.ok(enemies.every(enemy => Object.keys(enemy.statuses).length === 0));
    enemies[0].hp = 1;
    enemies[0].statuses.poison = { turns: 3 };
    session.game.party[0].hp = 5;
    session.game.party[0].mp = 1;
    session.run.battle.allies[0].statuses.poison = { turns: 2, n: 1 };
    session.run.quiz.asked++;
    const result = flee(world, session);
    assert.equal(result.loot, null);
    assert.deepEqual(result.growth, []);
    assert.equal(session.run.floor, 2);
    assert.equal(session.run.battleIndex, 0);
    assert.equal(session.run.state, 'ready');
    assert.equal(session.run.cleared, false);
    assert.deepEqual(session.run.worldClears, {});
    assert.equal(session.run.bossEncounter, undefined);
    assert.throws(() => chooseWorldExit(world, session, 'left', session.run.worldVisit), /出口/);
    session = new GameSession({ storage });
    normalizeGame(world, session.game, session.run);
    assert.equal(session.run.floor, 2);
    assert.equal(session.run.quiz.asked, attempt + 1);
    assert.equal(session.game.party[0].hp, 5);
    assert.equal(session.game.party[0].mp, 1);
    assert.ok(session.game.party[0].persist.includes('poison'));
  }
  assert.ok(formations.size > 1, '乱数を巻き戻さず、再挑戦ごとに通常敵を再抽選する');
  assert.deepEqual(session.run.earned, before.earned);
  assert.deepEqual(session.run.backpack, before.backpack);
  assert.equal(session.game.gold, before.gold);
  assert.equal(session.game.rankPoints, before.rankPoints);
  assert.deepEqual(session.game.party.map(({ xp, ap }) => ({ xp, ap })), before.growth);
  assert.deepEqual(session.game.worldJourney, before.map);
  win(world, session);
  assert.equal(session.run.floor, 3);
});

test('1階に複数戦ある旧形式でも、逃走では階も階内の戦闘番号も進まない', () => {
  const { session } = fixture(world);
  session.run.route[0].battles = 3;
  win(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 1);
  startNextBattle(world, session);
  flee(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 1);
  win(world, session);
  assert.equal(session.run.floor, 1);
  assert.equal(session.run.battleIndex, 2);
});

for (const floor of [2, 4]) test(`${floor === 2 ? '途中の中ボス' : '最終ボス'}は取り巻きも同じ編成で全回復し、状態異常・能力変化を持ち越さない`, () => {
  let { session, storage } = fixture(legacy, 'mossy_cave');
  // 中間にもボスを置いた経路を使い、位置によらず同じ再戦処理になることを確かめる。
  session.run.floor = floor;
  const row = session.run.route.find(row => row.floor === floor);
  row.introEncounter = null;
  row.lastBattleIsBoss = true;
  row.bossEscorts = 2;
  startNextBattle(legacy, session);
  const original = JSON.parse(JSON.stringify(session.run.battle.enemies));
  assert.equal(original.length, 3);
  assert.ok(original[0].boss);
  const elites = session.run.elitesSeen;
  for (let attempt = 0; attempt < 2; attempt++) {
    session.run.battle.enemies.forEach(enemy => {
      enemy.hp = 0;
      enemy.mp = 0;
      enemy.str *= 2;
      enemy.buffs.str = [0.5, 3];
      enemy.debuffs.def = [0.3, 3];
      enemy.statuses.poison = { turns: 3 };
      enemy.statusHits.sleep = 2;
      enemy.controlGuardUntil = 10;
    });
    flee(legacy, session);
    assert.equal(session.run.floor, floor);
    assert.equal(session.run.battleIndex, 0);
    assert.equal(session.run.state, 'ready');
    assert.equal(session.run.cleared, false);
    assert.throws(() => returnToTown(legacy, session), /帰れない/);
    session = new GameSession({ storage });
    normalizeGame(legacy, session.game, session.run);
    startNextBattle(legacy, session);
    assert.deepEqual(session.run.battle.enemies, original);
    assert.equal(session.run.elitesSeen, elites);
  }
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  session.run.battle.result = 'win';
  afterBattle(legacy, session);
  assert.equal(session.run.bossEncounter, undefined);
  if (floor === 2) {
    assert.equal(session.run.floor, 3);
    assert.equal(session.run.cleared, false);
    startNextBattle(legacy, session);
    assert.ok(session.run.battle.enemies.every(enemy => !enemy.boss));
  } else assert.equal(session.run.state, 'cleared');
});

test('更新前に開始したボス戦のセーブでも、逃走後は同じ位置で全回復したボスに再挑戦できる', () => {
  const { session, storage } = fixture(legacy, 'mossy_cave');
  session.run.floor = 4;
  startNextBattle(legacy, session);
  const bossId = session.run.battle.enemies[0].monsterId;
  delete session.run.bossEncounter;
  session.run.battle.enemies[0].hp = 1;
  session.run.battle.enemies[0].mp = 0;
  session.save();
  const loaded = new GameSession({ storage });
  flee(legacy, loaded);
  startNextBattle(legacy, loaded);
  const boss = loaded.run.battle.enemies[0];
  assert.equal(loaded.run.floor, 4);
  assert.equal(boss.monsterId, bossId);
  assert.equal(boss.hp, boss.maxHp);
  assert.equal(boss.mp, boss.maxMp);
});
