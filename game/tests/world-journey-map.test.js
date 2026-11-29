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
