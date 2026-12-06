import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('MAP5の通常・固定・賞金首は全9地点で既存IDに一致するPNGを表示できる', () => {
  const data = loadData({ worldLayout: 'map5' });
  const authored = new Set(Object.values(JSON.parse(readFileSync(new URL('../verification/map5-ordinary-complete/manifest.json', import.meta.url), 'utf8'))).flat());
  assert.equal(authored.size, 31);
  const found = new Set();
  const nodes = data.worldRoutes.nodes.filter(node => node.region === 5);
  assert.equal(nodes.length, 9);
  const shared = ['map4_obsid_quarn','map4_melt_shara','map4_melt_volk'];
  for (const id of shared) {
    const encounters = nodes.filter(node => node.habitat.some(enemy => enemy.id === id));
    assert.ok(encounters.length > 0, id);
    const previous = data.worldRoutes.nodes.find(node => node.region === 4 && node.habitat.some(enemy => enemy.id === id));
    assert.ok(previous, id);
    for (const node of encounters) {
      assert.equal(enemySpriteUrl(node.id,id), enemySpriteUrl(previous.id,id));
      assert.match(enemySpriteUrl(node.id,id), new RegExp('/'+id+'[.]png$'));
    }
  }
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
  assert.equal(enemySpriteUrl('map5_sector_zero','unregistered_test_enemy'),undefined);
});
