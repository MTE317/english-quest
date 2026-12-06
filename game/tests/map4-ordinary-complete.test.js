import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('MAP4の通常・固定・賞金首は全9地点で既存IDに一致するPNGを表示できる', () => {
  const data = loadData({ worldLayout: 'map5' });
  const authored = new Set(Object.values(JSON.parse(readFileSync(new URL('../verification/map4-ordinary-complete/manifest.json', import.meta.url), 'utf8'))).flat());
  assert.equal(authored.size, 32);
  const found = new Set();
  const nodes = data.worldRoutes.nodes.filter(node => node.region === 4);
  assert.equal(nodes.length, 9);
  for (const node of nodes) {
    for (const {id} of node.habitat) {
      const url = enemySpriteUrl(node.id,id);
      assert.ok(url, node.key+':'+id);
      const png = readFileSync(new URL(url));
      assert.equal(png.subarray(1,4).toString(),'PNG',id);
      if (authored.has(id)) {
        found.add(id);
        assert.equal(png[25],6,id+' RGBA');
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [48,48], id);
      }
    }
  }
  assert.deepEqual(found, authored);
  assert.equal(enemySpriteUrl('map4_ancient_dragon_den','unregistered_test_enemy'),undefined);
});
