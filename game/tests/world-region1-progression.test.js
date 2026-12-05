import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { afterBattle, chooseWorldExit, flushPendingLoot, returnItems, returnToTown, startNextBattle, startRun } from '../js/dungeon.js';
import { itemShopStock } from '../js/town.js';
import { worldEntries, worldNode } from '../js/world-journey.js';

const data = realGameData({ world: 2 });
const specs = ['warrior','knight','white_mage','black_mage','thief','bard'].map(job => ({ name: job, job, icon: 'human_01' }));
function fixture() {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(createNewGame(data, specs));
  return { storage, session };
}
const start = (session, key) => startRun(data, session, {
  dungeonId: worldNode(data, key).id, stoneId: '00', quizState: { asked: 0 }, seed: 37,
});
function clear(session) {
  const node = worldNode(data, session.run.dungeonId);
  const enemies = [];
  for (let i = 0; i < node.battles; i++) {
    startNextBattle(data, session);
    const battle = session.run.battle;
    enemies.push(battle.enemies.map(enemy => enemy.monsterId));
    session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
    session.run.battle.result = 'win';
    afterBattle(data, session);
    flushPendingLoot(data, session);
  }
  assert.equal(session.run.state, 'cleared');
  return enemies;
}
const exit = (session, direction) => chooseWorldExit(data, session, direction, session.run.worldVisit);
const entrances = session => worldEntries(data, session.game).map(node => node.key);

test('AからBへ分岐、実入場でのみワープ解放、再読込しても帰還制限を維持', () => {
  const { session, storage } = fixture();
  assert.deepEqual(entrances(session), ['A']);
  assert.throws(() => start(session, 'B'), /入口/);
  start(session, 'A');
  session.game.items.return_feather = 1;
  assert.throws(() => returnToTown(data, session, 'return_feather'), /踏破後/);
  clear(session);
  assert.ok(session.game.worldJourney.seen.includes('B'));
  assert.deepEqual(entrances(session), ['A']);
  assert.equal(session.game.cleared.region1_a, 1);
  exit(session, 'left');
  const resumed = new GameSession({ storage });
  assert.equal(resumed.run.dungeonId, 'region1_b');
  assert.deepEqual(entrances(resumed), ['A', 'B']);
  assert.throws(() => returnToTown(data, resumed), /踏破後/);
  clear(resumed);
  returnToTown(data, resumed);
  assert.equal(resumed.run, null);
  assert.equal(resumed.game.cleared.region1_a, 1);
  assert.equal(resumed.game.cleared.region1_b, 1);
});

test('Aを踏破してBで全滅：今回の金・戦利品だけ失い、日付・踏破・名声・到達は残る', () => {
  const { session } = fixture();
  const { day, gold } = session.game;
  start(session, 'A');
  clear(session);
  const points = session.game.rankPoints;
  assert.ok(points > 0);
  exit(session, 'left');
  startNextBattle(data, session);
  session.game.gold += 4321;
  session.run.backpack.materials.slime_mat = 5;
  session.run.battle.allies.forEach(ally => { ally.hp = 0; });
  session.game.party.forEach(member => { member.hp = 0; });
  session.run.battle.result = 'lose';
  assert.equal(afterBattle(data, session).wiped, true);
  assert.equal(session.game.gold, gold);
  assert.equal(session.game.storage.materials.slime_mat, undefined);
  assert.equal(session.game.day, day + 1);
  assert.equal(session.game.cleared.region1_a, 1);
  assert.equal(session.game.cleared.region1_b, undefined);
  assert.equal(session.game.rankPoints, points);
  assert.ok(session.game.guildRecords.clears.includes('region1_a'));
  assert.deepEqual(entrances(session), ['A','B']);
});

test('Gは区画で敵が変わり、6戦目のボス撃破後に石へ到達しても強制帰還しない', () => {
  const { session, storage } = fixture();
  start(session, 'A'); clear(session); exit(session, 'left');
  clear(session); exit(session, 'forward');
  clear(session); exit(session, 'forward');
  const enemies = clear(session);
  const g = worldNode(data, 'G');
  for (const id of enemies.slice(0, 3).flat()) assert.ok(g.sections[0].pool.includes(id), id);
  for (const id of enemies.slice(3, 5).flat()) assert.ok(g.sections[1].pool.includes(id), id);
  assert.deepEqual(enemies[5], [g.bossId]);
  assert.equal(exit(session, 'forward').stoneId, 'region1_frontier');
  const resumed = new GameSession({ storage });
  assert.equal(resumed.run.worldFrontier, 'region1_frontier');
  assert.ok(resumed.game.worldJourney.stones.includes('region1_frontier'));
  assert.throws(() => exit(resumed, 'forward'), /出口/);
  returnToTown(data, resumed);
  assert.equal(resumed.run, null);
});

test('新規開始では羽の配布と販売なし。旧地図の履歴と羽は一度だけ移行する', () => {
  const { session } = fixture();
  const fresh = session.game;
  assert.equal(fresh.items.return_feather, undefined);
  assert.equal(fresh.gold, data.balance.new_game.gold);
  assert.ok(!itemShopStock(data, fresh).some(x => x.item.id === 'return_feather'));

  const legacyData = realGameData({ world: true });
  const game = createNewGame(legacyData, specs);
  game.items.return_feather = 4;
  game.cleared = { world_c: 1, world_e: 2, world_l: 3 };
  game.worldJourney.visited = ['A','C','E','L'];
  game.worldJourney.exits = ['A:left','C:right'];
  game.worldJourney.paths = ['A:left','C:right'];
  game.guildRecords.clears = ['C','E','L'];
  const old = structuredClone(game.worldJourney);
  const before = game.gold;
  normalizeGame(data, game);
  assert.deepEqual(game.worldJourney.legacy, old);
  assert.deepEqual(game.worldJourney.visited, ['A','E','C']);
  assert.deepEqual(game.worldJourney.paths, ['A:left']);
  assert.equal(game.cleared.region1_e, 1);
  assert.equal(game.cleared.region1_c, 2);
  assert.equal(game.cleared.world_l, 3);
  assert.ok(game.guildRecords.clears.includes('region1_c'));
  assert.ok(game.guildRecords.clears.includes('region1_e'));
  assert.equal(game.items.return_feather, undefined);
  assert.equal(game.gold, before + 4 * data.items.get('return_feather').price);
  const after = structuredClone(game);
  normalizeGame(data, game);
  assert.deepEqual(game.worldJourney, after.worldJourney);
  assert.equal(game.gold, after.gold);
});

test('旧遠征を新データで再開して旧ルートを進み、残った羽だけを帰還後に精算', () => {
  const legacyData = realGameData({ world: true });
  const storage = new MemoryStorage();
  const original = new GameSession({ storage });
  original.startNew(createNewGame(legacyData, specs));
  original.game.items.return_feather = 3;
  startRun(legacyData, original, { dungeonId: 'world_a', stoneId: '00', quizState: { asked: 0 }, seed: 71 });
  const old = new GameSession({ storage });
  normalizeGame(data, old.game, old.run);
  assert.equal(old.run.dungeonId, 'world_a');
  assert.deepEqual(returnItems(data, old.game, old.run), ['return_feather']);
  for (let i = 0; i < 3; i++) {
    startNextBattle(data, old);
    old.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
    old.run.battle.result = 'win';
    afterBattle(data, old);
  }
  exit(old, 'left');
  assert.equal(old.run.dungeonId, 'world_b');
  const gold = old.game.gold;
  returnToTown(data, old, 'return_feather');
  normalizeGame(data, old.game);
  assert.ok(old.game.worldJourney.legacy.visited.includes('B'));
  assert.ok(entrances(old).includes('B'));
  assert.equal(old.game.cleared.region1_a, 1);
  assert.equal(old.game.gold, gold + 2 * data.items.get('return_feather').price);
  assert.equal(old.game.items.return_feather, undefined);
});

test('新しい遠征では戦闘途中のHP・MP・状態・出題を保存し、再抽選せずに再開', () => {
  const { storage, session } = fixture();
  start(session, 'A');
  startNextBattle(data, session);
  const b = session.run.battle;
  b.enemies[0].hp -= 1;
  b.enemies[0].mp = 0;
  b.enemies[0].statuses.poison = { remaining: 3 };
  session.run.quiz = { asked: 5 };
  session.game.party[0].hp -= 2;
  assert.equal(session.save(), true);
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assert.deepEqual(resumed.run.battle.enemies, b.enemies);
  assert.equal(resumed.game.party[0].hp, session.game.party[0].hp);
  assert.equal(resumed.run.quiz.asked, 5);
});
