import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { afterBattle, chooseWorldExit, flushPendingLoot, returnToTown, startNextBattle, startRun } from '../js/dungeon.js';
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
