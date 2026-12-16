import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

// Follow the same sprite size contract as the MAP4 and MAP5 coverage tests.
const { enemies } = JSON.parse(readFileSync(new URL('../../data/world_enemy_redesign.json', import.meta.url)));
const sizeByGrade = { normal: 48, seasonal: 48, strong: 64, midboss: 64, regionalBoss: 72, optionalBoss: 72, bounty: 72 };

test('MAP3の通常・固定・賞金首は全9地点で既存IDに一致するPNGを表示できる', () => {
  const data = loadData({ worldLayout: 'map5' });
  const authored = new Set(Object.values(JSON.parse(readFileSync(new URL('../verification/map3-ordinary-complete/manifest.json', import.meta.url), 'utf8'))).flat());
  assert.equal(authored.size, 22);
  const found = new Set();
  const nodes = data.worldRoutes.nodes.filter(node => node.region === 3);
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
        const size = sizeByGrade[enemies[id]?.grade];
        assert.ok(size, id+' art grade');
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size,size], id);
      }
    }
  }
  assert.deepEqual(found, authored);
  assert.equal(enemySpriteUrl('map3_abyssal_trench','unregistered_test_enemy'),undefined);
});
