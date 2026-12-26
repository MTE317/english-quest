import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { realGameData } from './helpers.js';

const read = name => JSON.parse(readFileSync(new URL('../../data/' + name, import.meta.url)));
const cfg = read('legacy/world_region1.json');
const old = read('legacy/world_routes.json');
const data = realGameData();
const nodes = new Map(cfg.nodes.map(n => [n.key, n]));
const stones = new Map(cfg.stones.map(s => [s.id, s]));
const seasons = ['spring', 'summer', 'autumn', 'winter'];
const [entry] = stones.get(cfg.startStone).entries;

function reachable(season, blocked) {
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id) || id === blocked) continue;
    seen.add(id);
    queue.push(...(nodes.get(id)?.exits ?? []).filter(e => !e.seasons || e.seasons.includes(season)).map(e => e.to));
  }
  return seen;
}

test('入口は1つ、全季節で各地点に到達でき、次地域への道は峠を通る', () => {
  assert.equal(stones.get(cfg.startStone).entries.length, 1);
  const frontier = cfg.stones.find(s => s.id !== cfg.startStone);
  assert.deepEqual(frontier.entries, []);
  for (const season of seasons) {
    assert.deepEqual(reachable(season), new Set([...nodes.keys(), frontier.id]));
    assert.ok(!reachable(season, 'G').has(frontier.id));
    assert.ok(reachable(season, 'B').has(frontier.id));
    assert.ok(reachable(season, 'C').has(frontier.id));
  }
  assert.equal(nodes.get('E').exits.length, 0);
  assert.ok(nodes.get('B').exits.some(exit => exit.to === entry));
});

test('旧地図と保存IDが重ならず、戦闘数と出口の制約を守る', () => {
  const ids = [...cfg.nodes.map(n => n.id), ...stones.keys()];
  assert.equal(new Set(ids).size, ids.length);
  const oldIds = [...old.nodes.map(n => n.id), ...old.stones.map(s => s.id)];
  assert.ok(ids.every(id => !oldIds.includes(id)));
  assert.equal(nodes.size, cfg.nodes.length);
  for (const n of cfg.nodes) {
    assert.ok(data.dungeons.has(n.source));
    assert.ok(Number.isInteger(n.battles) && n.battles >= 1 && n.battles <= 10);
    assert.equal(n.battles, n.sections.reduce((sum, s) => sum + s.battles, Number(Boolean(n.bossId))));
    assert.ok(n.exits.length <= 3);
    assert.equal(n.exits.length, new Set(n.exits.map(e => e.direction)).size);
    for (const e of n.exits) {
      assert.ok(['left','forward','right'].includes(e.direction));
      assert.ok(nodes.has(e.to) || stones.has(e.to));
    }
  }
});

test('全区画の敵が実在し、季節を問わず通常戦を組める', () => {
  for (const n of cfg.nodes) {
    if (n.bossId) assert.ok(data.monsters.get(n.bossId)?.isBoss, n.id);
    for (const s of n.sections) {
      assert.ok(Number.isInteger(s.battles) && s.battles > 0);
      assert.equal(s.pool.length, new Set(s.pool).size);
      assert.deepEqual(new Set(Object.keys(s.weights)), new Set(s.pool));
      assert.ok(s.pool.every(id => data.monsters.has(id) && !data.monsters.get(id).isBoss && s.weights[id] > 0), n.id);
      assert.equal(s.counts.length, 2);
      assert.ok(s.counts[0] <= s.counts[1] && s.counts.every(c => Number.isInteger(c) && c >= 1 && c <= 8));
      for (const season of seasons) assert.ok(s.pool.some(id => ['all', season].includes(data.monsters.get(id).season)), n.id + ' ' + season);
    }
  }
});
