import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { battleEnemyArt, enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('MAP3〜5の固定ボスは各敵専用の透過スプライトを規定サイズで描画する', t => {
  const data = loadData({ worldLayout: 'map5' });
  const counts = new Map();
  const ids = new Set();
  const createElement = tag => ({
    tag, attrs: {}, listeners: {}, children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(k, v) { this.listeners[k] = v; },
    append(node) { this.children.push(node); },
  });
  const previous = globalThis.document;
  globalThis.document = { createElement };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  for (const node of data.worldRoutes.nodes.filter(n => [3, 4, 5].includes(n.region))) {
    for (const fight of Object.values(node.fixedBattles ?? {})) {
      const monsterId = fight.boss;
      assert.ok(fight.enemies.includes(monsterId));
      assert.ok(!ids.has(monsterId), monsterId);
      ids.add(monsterId);
      counts.set(node.region, (counts.get(node.region) ?? 0) + 1);
      assert.ok(data.monsters.has(monsterId), monsterId);
      const url = enemySpriteUrl(node.id, monsterId);
      const imgName = new URL(url).pathname.split('/').at(-1);
      assert.equal(imgName, monsterId + '.png');
      const file = readFileSync(new URL(url));
      const size = fight.label === '中ボス' ? 64 : 72;
      assert.deepEqual(file.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      assert.equal(file.readUInt32BE(16), size, monsterId);
      assert.equal(file.readUInt32BE(20), size, monsterId);
      assert.ok([4, 6].includes(file.readUInt8(25)) || file.includes(Buffer.from('tRNS')), '透明度付きPNG: ' + monsterId);
      const icon = data.monsters.get(monsterId).icon;
      const wrapper = battleEnemyArt(node.id, { monsterId, icon });
      const img = wrapper.children[0];
      assert.equal(img.attrs.src, url);
      assert.equal(Number(img.attrs.width), size);
      assert.equal(Number(img.attrs.height), size);
      img.listeners.error();
      assert.equal(wrapper.textContent, icon);
      assert.equal(enemySpriteUrl('region1_b', monsterId), undefined);
    }
  }
  assert.deepEqual([...counts], [[3, 6], [4, 6], [5, 7]]);
});
