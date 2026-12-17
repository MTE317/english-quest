import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { startRun } from '../js/dungeon.js';
import { worldEntries, worldGraph, worldNode } from '../js/world-journey.js';
import { createJourneyDeparture } from '../js/ui/world-journey-view.js';

const data = await loadLiveData();
const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
const stones = data.worldRoutes.stones;
const origin = data.worldRoutes.startStone;
const published = stones.filter(s => s.entries.length);
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const regionalNodes = stone => nodes.filter(n => (n.region ?? 1) === stone.region);

test('公開45地点の出発一覧は地域ごとに9地点、重複なし。将来のMAPは空欄', t => {
  class TestNode {
    constructor(tag, text = '') { this.tag = tag; this.textContent = text; this.children = []; this.attrs = {}; }
    append(...children) { this.children.push(...children); }
    setAttribute(key, value) { this.attrs[key] = value; }
    addEventListener() {}
    get text() { return this.textContent + this.children.map(c => c.text).join(''); }
  }
  const oldDoc = globalThis.document, oldNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: tag => new TestNode(tag),
    createElementNS: (_ns, tag) => new TestNode(tag),
    createTextNode: text => new TestNode('', String(text)),
  };
  t.after(() => { globalThis.document = oldDoc; globalThis.Node = oldNode; });
  const collect = (root, pred) => [...(pred(root) ? [root] : []), ...root.children.flatMap(c => collect(c, pred))];
  const game = fresh();
  game.worldJourney.stones = stones.map(s => s.id);
  game.worldJourney.visited = nodes.map(n => n.key);
  game.worldJourney.seen = [...game.worldJourney.visited];
  assert.equal(nodes.length, 45);
  const listed = [];
  for (const stone of stones) {
    const expected = regionalNodes(stone);
    const entries = worldEntries(data, game, stone.id);
    assert.deepEqual(new Set(entries.map(n => n.key)), new Set(expected.map(n => n.key)), stone.id);
    assert.equal(entries.length, expected.length, stone.id);
    assert.equal(entries.length, stone.region <= 5 ? 9 : 0, stone.id);
    listed.push(...entries.map(n => n.id));
    const view = createJourneyDeparture({data, game, selectedStone: stone.id, onStone() {}, onDungeon() {}});
    const buttons = collect(view, n => n.className === 'atlas-destination');
    assert.deepEqual(buttons.map(b => b.children[0].text), entries.map(n => n.name), stone.id);
  }
  assert.equal(listed.length, 45);
  assert.equal(new Set(listed).size, 45);
});

test('MAP解放と実入場の条件を維持し、遠征中の続行入口は従来どおり', () => {
  const game = fresh();
  const stone = published.find(s => s.region === 2);
  const extra = regionalNodes(stone).find(n => !stone.entries.includes(n.key));
  game.worldJourney.seen.push(extra.key); // 発見だけでは未解放
  assert.deepEqual(worldEntries(data, game, stone.id), []);
  game.worldJourney.stones.push(stone.id);
  assert.deepEqual(worldEntries(data, game, stone.id).map(n => n.key), stone.entries);
  game.worldJourney.visited.push(extra.key);
  assert.ok(worldEntries(data, game, stone.id).includes(extra));
  assert.ok(!worldEntries(data, game, origin).includes(extra));
  assert.deepEqual(worldEntries(data, game, stone.id, { includeWarps: false }).map(n => n.key), stone.entries);
});

test('旧MAP1集中ワープの保存記録を維持し、再読込後は所属MAPからのみ出発できる', () => {
  for (const stone of published.filter(s => s.region > 1)) {
    const storage = new MemoryStorage();
    let session = new GameSession({storage});
    const game = fresh();
    const entry = worldNode(data, stone.entries[0]);
    const extra = regionalNodes(stone).find(n => !stone.entries.includes(n.key));
    game.worldJourney.stones.push(stone.id);
    game.worldJourney.visited.push(entry.key, extra.key);
    game.worldJourney.paths.push(`${origin}:${entry.key}`, `${origin}:${extra.key}`);
    session.startNew(game);
    session = new GameSession({storage});
    const graph = worldGraph(data, session.game);
    for (const node of [entry, extra]) {
      assert.ok(graph.edges.some(e => e.from === stone.id && e.to === node.key && e.passed));
      assert.ok(!graph.edges.some(e => e.from === origin && e.to === node.key));
      assert.ok(session.game.worldJourney.paths.includes(`${origin}:${node.key}`));
    }
    assert.throws(() => startRun(data, session, { dungeonId: extra.id, worldStoneId: origin, stoneId: '00', seed: 123 }), /出発できる入口/);
    assert.equal(session.run, null);
    startRun(data, session, { dungeonId: extra.id, worldStoneId: stone.id, stoneId: '00', seed: 123 });
    session = new GameSession({storage});
    assert.equal(session.run.dungeonId, extra.id);
    assert.equal(session.run.worldStoneId, stone.id);
    assert.ok(session.game.worldJourney.paths.includes(`${stone.id}:${extra.key}`));
  }
});
