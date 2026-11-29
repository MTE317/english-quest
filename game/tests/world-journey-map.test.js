import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { ensureWorldJourney, worldGraph, revealWorldExits, worldNode } from '../js/world-journey.js';

const data = realGameData({ world: true });

test('地図は訪れた場所と始まりの入口だけ名前を出し、見つけた道の先は「？？？」', () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  const map = ensureWorldJourney(data, game);
  const entries = data.worldRoutes.stones.find(s => s.id === data.worldRoutes.startStone).entries;
  let graph = worldGraph(data, game, 'spring');
  assert.deepEqual(graph.nodes.map(n => n.key).sort(), [...entries].sort(), '最初は入口だけ');
  assert.ok(graph.nodes.every(n => !n.unknown));
  // 入口の1つを訪れて出口を見つける
  const first = worldNode(data, entries[0]);
  map.visited.push(first.key);
  revealWorldExits(data, game, { dungeonId: first.id });
  graph = worldGraph(data, game, 'spring');
  const unknown = graph.nodes.filter(n => n.unknown);
  assert.ok(unknown.length > 0, '見つけた道の先は位置だけ出る');
  for (const n of unknown) {
    assert.equal(n.name, '？？？');
    assert.ok(!map.visited.includes(n.key) && !entries.includes(n.key));
  }
  for (const n of graph.nodes.filter(n => !n.unknown)) assert.ok(map.visited.includes(n.key) || entries.includes(n.key), n.key);
  // 訪れると名前が出る
  map.visited.push(unknown[0].key);
  assert.equal(worldGraph(data, game, 'spring').nodes.find(n => n.key === unknown[0].key).name, worldNode(data, unknown[0].key).name);
});

test('通常攻撃のMP回復は最大MPの10%、敵のAPは以前の5倍', () => {
  assert.equal(data.balance.mp_rules.normal_attack_regen_rate, 0.1);
  assert.equal(data.monsters.get('slime').baseAp, 5);
  for (const m of data.monsters.values()) if (Number.isSafeInteger(m.baseAp)) assert.equal(m.baseAp % 5, 0, m.id);
});

test('ワープストーンの欠片：森境の旧道・霧深い林道を踏破すると、始まりのストーンから直接出発できる', async () => {
  const { worldEntries, gainWarpShard, warpShardEntries } = await import('../js/world-journey.js');
  const game = createNewGame(data, defaultPartySpecs(data));
  ensureWorldJourney(data, game);
  const shardKeys = data.worldRoutes.nodes.filter(n => n.warpShard).map(n => n.key).sort();
  assert.deepEqual(shardKeys, ['D', 'F', 'J']);
  const start = data.worldRoutes.startStone;
  assert.ok(!worldEntries(data, game, start).some(n => n.key === 'D'));
  assert.equal(gainWarpShard(data, game, { dungeonId: worldNode(data, 'A').id }), false, '欠片のない地点では得られない');
  assert.equal(gainWarpShard(data, game, { dungeonId: worldNode(data, 'D').id }), true);
  assert.equal(gainWarpShard(data, game, { dungeonId: worldNode(data, 'D').id }), false, '二度目は増えない');
  assert.deepEqual(warpShardEntries(data, game).map(n => n.key), ['D']);
  assert.ok(worldEntries(data, game, start).some(n => n.key === 'D'));
  assert.ok(worldGraph(data, game, 'spring').edges.some(e => e.shard && e.to === 'D'));
});

test('欠片の地点を踏破すると遠征中に欠片が入り、クリア画面用の印も付く', async () => {
  const { MemoryStorage } = await import('./helpers.js');
  const { GameSession } = await import('../js/save.js');
  const { startRun, startNextBattle, afterBattle } = await import('../js/dungeon.js');
  // 欠片から出発した遠征で、その地点を踏破する（欠片は一度外してから踏破で得る）
  const session = new GameSession({ storage: new MemoryStorage() });
  const game = createNewGame(data, defaultPartySpecs(data));
  ensureWorldJourney(data, game).shards = ['F'];
  session.startNew(game);
  startRun(data, session, { dungeonId: worldNode(data, 'F').id, stoneId: '00', quizState: null, seed: 5 });
  session.updateRun((run, g) => { g.worldJourney.shards = []; });
  for (let i = 0; i < worldNode(data, 'F').battles; i++) {
    startNextBattle(data, session);
    const b = session.run.battle; b.result = 'win'; for (const e of b.enemies) e.hp = 0;
    afterBattle(data, session, () => {});
    if (session.run.state === 'loot') session.updateRun(run => { run.pendingLoot = []; run.state = run.afterLoot ?? 'ready'; });
  }
  assert.equal(session.run.state, 'cleared');
  assert.equal(session.run.warpShardGained, 'F');
  assert.deepEqual(session.game.worldJourney.shards, ['F']);
});

test('春霞の渡り路の欠片は春だけ使える', async () => {
  const { worldEntries, warpShardEntries, warpShardSeasonLabel, currentSeasonId } = await import('../js/world-journey.js');
  const { calendarOf } = await import('../js/town.js');
  const game = createNewGame(data, defaultPartySpecs(data));
  ensureWorldJourney(data, game).shards = ['J'];
  const start = data.worldRoutes.startStone;
  const dayOf = season => { for (let d = 1; d < 400; d++) if (calendarOf(data, d).season?.id === season) return d; };
  for (const day of [1, 31, 61, 91, 121]) assert.equal(currentSeasonId(data, { day }), calendarOf(data, day).season?.id, `day ${day}`);
  game.day = dayOf('spring');
  assert.ok(worldEntries(data, game, start).some(n => n.key === 'J'));
  game.day = dayOf('summer');
  assert.ok(!worldEntries(data, game, start).some(n => n.key === 'J'), '春以外は出発先に出ない');
  assert.deepEqual(warpShardEntries(data, game, { includeOutOfSeason: true }).map(n => n.key), ['J'], '画面では季節外として見せる');
  assert.equal(warpShardSeasonLabel(data, worldNode(data, 'J')), '春のみ');
});

test('おまかせ装備：評価式に入らない追加効果は、種類を見ずに数値の合計が多い方を選ぶ', async () => {
  const { makeGear, equipRecommended } = await import('../js/character.js');
  const game = createNewGame(data, defaultPartySpecs(data));
  const m = game.party.find(x => x.job === 'warrior') ?? game.party[0];
  // 胴は1枠だけなので、同じ素体なら追加効果の合計が多い方が選ばれる
  m.equip.body = null; m.loadout = { actions: [], passives: [] };
  const plain = makeGear(game, 'heavy_body_t2', { affixes: {} });
  const rich = makeGear(game, 'heavy_body_t2', { affixes: {} });
  rich.enchants = [{ stat: 'ELEM_RES:fire', value: 10 }, { stat: 'COUNTER', value: 3 }];
  game.storage.gear = [plain, rich];
  equipRecommended(data, game, m);
  assert.equal(m.equip.body?.uid, rich.uid);
});
