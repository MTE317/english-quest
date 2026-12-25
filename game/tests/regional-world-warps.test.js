import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { startRun } from '../js/dungeon.js';
import { frontierNotice, worldEntries, worldGraph, worldNode } from '../js/world-journey.js';
import { createJourneyDeparture } from '../js/ui/world-journey-view.js';

const data = await loadLiveData();
const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
const stones = data.worldRoutes.stones;
const origin = data.worldRoutes.startStone;
const published = stones.filter(s => s.entries.length);
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const regionalNodes = stone => nodes.filter(n => (n.region ?? 1) === stone.region);

test('全20地域に正式な地名と転移石名があり、すべての転移石を配置する', () => {
  const regions = Object.values(data.worldRoutes.regions);
  assert.deepEqual(regions.map(r => r.name), [
    'リュミナ平原', 'ヴェルデン地方', 'ミレシア海岸', 'グランヴァル山脈', '地底都市オルディス',
    'フロストリア氷原', 'ミュセリア樹海', 'サルファン塩原', 'エルシェル群島', '鏡界ミラージュ',
    '生体迷宮ヴェナ', 'ガルゼア大峡谷', '時の断層クロノア', '万象書庫アーカディア', 'アルケミア荒野',
    '逆転大陸グラヴィス', '原初界ユグドラ', '終焉界ネクロディア', '永劫戦域ヴァルヘルム', '外星界アストレア',
  ]);
  assert.equal(new Set(regions.map(r => r.stone)).size, 20);
  for (const region of regions) assert.match(region.stone, /^[ァ-ヶー]+の転移石$/);
  assert.equal(stones.length, 20);
  assert.equal(published.length, 20);
  // 転移石を手動解放せず、初期地点から各出口と転移石の入口をたどる。
  const routes = new Map([
    ...stones.map(s => [s.id, s.entries]),
    ...nodes.map(n => [n.key, n.exits.map(e => e.to)]),
  ]);
  const reached = new Set([origin]);
  for (const key of reached) {
    assert.ok(routes.has(key), key);
    for (const to of routes.get(key)) reached.add(to);
  }
  assert.deepEqual(reached, new Set(routes.keys()));
  for (const stone of stones) {
    assert.equal(stone.name, regions[stone.region - 1].stone);
    assert.equal(stone.regionName, regions[stone.region - 1].name);
  }
});

test('旧セーブの転移石到着文を初回と再訪に分けて読み替える', () => {
  const stone = stones.find(s => s.region === 4);
  assert.equal(frontierNotice(stone, '「ワールドストーン4」を発見した。ワープを解放した。'),
    '新たな地域「グランヴァル山脈」を発見した！グランヴァルの転移石へのワープを解放した。');
  assert.equal(frontierNotice(stone, '「ワールドストーン4」に到着した。'), 'グランヴァルの転移石に到着した。');
  assert.equal(frontierNotice(stone), 'グランヴァルの転移石に到着した。');
});

test('公開123地点の出発一覧は最初の5地域は各9地点、氷原・樹海・群島・鏡界・ヴェナ・アーカディアは各6地点、ガルゼア・クロノア・アルケミア・グラヴィス・ユグドラ・ネクロディアは各5地点、塩原・ヴァルヘルム・アストレアは各4地点、重複なし', t => {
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
  delete game.habitatPurchases; // 購入記録のない旧セーブ
  const initial = createJourneyDeparture({data, game, selectedStone: origin});
  assert.match(initial.text, /リュミナ平原の地図/);
  assert.match(initial.text, /リュミナの転移石/);
  assert.doesNotMatch(initial.text, /ヴェルデン/);
  assert.doesNotMatch(initial.text, /★|[0-9]+(?:戦|階)/);
  game.worldJourney.stones = stones.map(s => s.id);
  game.worldJourney.visited = nodes.map(n => n.key);
  game.worldJourney.seen = [...game.worldJourney.visited];
  assert.equal(nodes.length, 123);
  const listed = [];
  for (const stone of stones) {
    const expected = regionalNodes(stone);
    const entries = worldEntries(data, game, stone.id);
    assert.deepEqual(new Set(entries.map(n => n.key)), new Set(expected.map(n => n.key)), stone.id);
    assert.equal(entries.length, expected.length, stone.id);
    assert.equal(entries.length, stone.region <= 5 ? 9 : [8,19,20].includes(stone.region) ? 4 : stone.region <= 11 || stone.region === 14 ? 6 : 5, stone.id);
    listed.push(...entries.map(n => n.id));
    // 到達済みでも購入は地点ごと。全地点の未購入・購入済みと、同じ地域内での混在を検査する。
    const show = () => createJourneyDeparture({data, game, selectedStone: stone.id, onStone() {}, onDungeon() {}});
    game.habitatPurchases = [];
    const view = show();
    assert.doesNotMatch(view.text, /★|[0-9]+(?:戦|階)/, stone.id);
    for (const purchased of [entries.slice(0, 1), entries]) {
      game.habitatPurchases = purchased.map(n => n.id);
      const labels = collect(show(), n => n.className === 'ex-rank');
      assert.deepEqual(labels.map(n => n.text), purchased.map(n => `★${n.rank}　${n.battles}戦`), stone.id);
    }
    assert.doesNotMatch(view.text, /MAP|ワールドマップ|ワールドストーン/);
    assert.equal(collect(view, n => n.tag === 'h2')[0].text, stone.regionName);
    assert.deepEqual(collect(view, n => n.tag === 'option').map(n => n.text), stones.map(s => s.regionName));
    assert.ok(view.text.includes(stone.name));
    assert.ok(view.text.includes(stone.regionName + 'の地図'));
    // 全地点・転移石が表示された地域地図で、ノード枠が重複しないことを確認する。
    const places = collect(view, n => n.tag === 'g' && n.attrs.class?.startsWith('journey-node'));
    const exits = new Set(expected.flatMap(n => n.exits.map(e => e.to)));
    assert.equal(places.length, expected.length + stones.filter(s => s === stone || exits.has(s.id)).length);
    const boxes = [];
    for (const place of places) {
      const { x, y, width, height } = place.children.find(n => n.tag === 'rect').attrs;
      const name = place.children.find(n => n.tag === 'text').text;
      for (const box of boxes) {
        assert.ok(x >= box.right || x + width <= box.left || y >= box.bottom || y + height <= box.top,
          `${stone.regionName}で「${box.name}」と「${name}」が重複`);
      }
      boxes.push({ name, left: x, top: y, right: x + width, bottom: y + height });
    }
    const buttons = collect(view, n => n.className === 'atlas-destination');
    assert.deepEqual(buttons.map(b => b.children[0].text), entries.map(n => n.name), stone.id);
  }
  assert.equal(listed.length, 123);
  assert.equal(new Set(listed).size, 123);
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
