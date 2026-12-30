import { monsterNameParts } from '../js/ui/monster-type-icons.js';
import { battleEnemyDetail } from '../js/ui/battle-enemy-detail.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogMonsters } from '../js/monster-catalog.js';
import { enemySpriteUrl, monsterSpriteUrl } from '../js/ui/enemy-sprite.js';
import { monsterCatalogDetail, monsterCatalogView } from '../js/ui/monster-catalog-view.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();

test('公開図鑑のすべての敵に戦闘と共通の画像がある', () => {
  const monsters = catalogMonsters(data);
  assert.ok(monsters.length > 0);
  for (const monster of monsters) {
    const src = monsterSpriteUrl(monster.id);
    assert.ok(src && existsSync(new URL(src)), monster.id);
    for (const site of data.worldRoutes.nodes.filter(n => n.habitat?.some(entry => entry.id === monster.id))) {
      assert.equal(src, enemySpriteUrl(site.id, monster.id), site.id + '/' + monster.id);
    }
  }
  assert.notEqual(monsterSpriteUrl('map1_old_road_knight'), monsterSpriteUrl('map1_castle_knight'));
});

test('発見済みの画像を一覧と詳細に表示し、未発見の画像は読み込まない', t => {
  class FakeNode {
    constructor(tag, text = '') {
      Object.assign(this, { tag, text, attrs: {}, listeners: {}, children: [] });
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener(name, listener) { this.listeners[name] = listener; }
    setAttribute(name, value) { this.attrs[name] = value; }
    get textContent() { return this.text + this.children.map(node => node.textContent).join(''); }
    set textContent(text) { this.text = text; this.children = []; }
  }
  const { document, Node } = globalThis;
  globalThis.document = {
    createElement: tag => new FakeNode(tag),
    createTextNode: text => new FakeNode('#text', text),
  };
  globalThis.Node = FakeNode;
  t.after(() => {
    if (document === undefined) delete globalThis.document;
    else globalThis.document = document;
    if (Node === undefined) delete globalThis.Node;
    else globalThis.Node = Node;
  });

  const game = { catalog: { monsters: ['slime'], defeats: {} } };
  const descendants = node => [node, ...node.children.flatMap(descendants)];
  const nodes = descendants(monsterCatalogView(data, game, {}));
  const images = nodes.filter(node => node.tag === 'img');
  assert.deepEqual(images.map(img => img.attrs.src), [monsterSpriteUrl('slime'), monsterSpriteUrl('slime')]);
  assert.deepEqual(images.map(img => [img.attrs.width, img.attrs.height, img.attrs.alt]),
    [[48, 48, ''], [64, 64, '']]);
  const hidden = nodes.find(node => node.attrs['aria-label'] === '未発見のモンスター');
  assert.equal(hidden.attrs.disabled, '');
  assert.equal(hidden.children[0].textContent, '？');
  assert.deepEqual(monsterCatalogDetail(data, game, data.monsters.get('cave_bat')), []);
  const portrait = nodes.find(node => node.children.includes(images[0]));
  images[0].listeners.error();
  assert.equal(portrait.textContent, '？');
  assert.equal(portrait.children.length, 0);

  const types = list => list.map(n=>n.attrs['data-monster-type']).filter(Boolean);
  assert.deepEqual(types(nodes), []); // Seen, not yet defeated.
  const enemy = {...data.monsters.get('slime'), monsterId:'slime', types:['amorphous','beast']};
  for (const count of [0,1]) {
    const detail = battleEnemyDetail(data, {catalog:{defeats:{slime:count}}}, enemy);
    const parts = monsterNameParts(data, enemy, detail).filter(Boolean);
    assert.equal(parts[0].textContent, enemy.name);
    assert.deepEqual(types(parts.flatMap(descendants)), count ? enemy.types : []);
  }
  const atlas = readFileSync(new URL('../art/items/monster-types.png', import.meta.url));
  assert.deepEqual([atlas.readUInt32BE(16),atlas.readUInt32BE(20)], [192,96]);
  const monsters = catalogMonsters(data);
  const sample = new Set([...data.monsterTypes.keys()].map(id=>monsters.find(m=>m.types.includes(id))));
  sample.add(monsters.find(m=>m.types.length===2));
  sample.add(monsters.find(m=>m.isRare));
  const positions = new Set();
  for (const m of sample) {
    const book = {monsters:[m.id], defeats:{[m.id]:1}};
    const all = descendants(monsterCatalogView(data, {catalog:book}, {}));
    assert.deepEqual(types(all), m.types, m.name);
    const title = all.find(n=>n.className==='catalog-monster-title');
    assert.equal(title.children[0].textContent, m.name);
    assert.deepEqual(types(descendants(title.children[1])), m.types);
    const site = data.worldRoutes.nodes.find(n=>n.habitat?.some(entry=>entry.id===m.id));
    if (site) {
      const [header] = monsterCatalogDetail(data, {catalog:book}, m, {showKind:false, dungeonId:site.id});
      const heading = descendants(header).find(n=>n.tag==='h2');
      assert.deepEqual(types(descendants(heading)), m.types);
    }
    const button = all.find(n=>n.attrs['aria-pressed']==='true' && n.tag==='button');
    assert.deepEqual(types(descendants(button)), []);
    for (const n of all.filter(n=>n.attrs['data-monster-type'])) {
      assert.ok(button.attrs['aria-label'].includes(n.attrs.title));
      positions.add(n.attrs.style);
      if (n.attrs['data-monster-type']==='giant') assert.equal(n.attrs.style,'background-position:80% 50%');
    }
  }
  assert.equal(positions.size,18);
});
