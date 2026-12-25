import test from 'node:test';
import assert from 'node:assert/strict';
import { createVictoryView } from '../js/ui/victory-view.js';

class TestNode {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; }
  set className(value) { this.attrs.class = value; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  append(...children) { this.children.push(...children); }
}

for (const cleared of [false, true]) {
  test(`勝利画面: ${cleared ? '踏破時は行き先が最上部' : '通常戦は報酬が最上部'}、回復・仲間の状態が後に並ぶ`, t => {
    const old = { Node: globalThis.Node, document: globalThis.document };
    Object.assign(globalThis, {
      Node: TestNode,
      document: { createElement: tag => new TestNode(tag), createTextNode: text => new TestNode(text) },
    });
    t.after(() => Object.assign(globalThis, old));
    const recovery = new TestNode('recovery');
    const status = new TestNode('party-status');
    const exits = new TestNode('exits');
    const town = new TestNode('town');
    const dock = cleared ? null : new TestNode('dock');
    const extra = new TestNode('notice');
    const view = createVictoryView({
      data: {}, game: {}, dungeon: { id: 'map1_grassland', name: '草原' },
      party: [], result: { loot: { gold: 30 }, growth: [] },
      backpack: '0個', totalGold: 30, actions: [recovery],
      primaryActions: cleared ? [exits, town] : [], status, dock, extras: [extra],
    });
    const content = view.children;
    const byClass = name => content.findIndex(node => node.attrs.class === name);
    assert.equal(content[0].attrs.class, 'victory-header');
    assert.equal(byClass('victory-rewards'), cleared ? 2 : 1);
    assert.equal(byClass('victory-actions'), cleared ? 3 : 2);
    assert.equal(content[byClass('victory-actions')].children[0], recovery);
    if (cleared) {
      assert.equal(byClass('victory-primary-actions'), 1);
      assert.deepEqual(content[1].children, [exits, town]);
    } else {
      assert.equal(byClass('victory-primary-actions'), -1);
    }
    assert.equal(content[content.length - (dock ? 2 : 1)], status);
    if (dock) assert.equal(content.at(-1), dock);
    assert.equal(content[content.indexOf(status) - 1].tag, 'details');
  });
}
