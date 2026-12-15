import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
});
