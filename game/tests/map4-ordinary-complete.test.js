import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadData } from '../../sim/balance.mjs';
import { battleEnemyArt, enemySpriteUrl, monsterSpriteUrl } from '../js/ui/enemy-sprite.js';

const { nodes: sites, enemies } = JSON.parse(readFileSync(new URL('../../data/world_enemy_redesign.json', import.meta.url)));
const sizeByGrade = { normal: 48, strong: 64, midboss: 64, regionalBoss: 72, optionalBoss: 72, bounty: 72 };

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
        const size = sizeByGrade[enemies[id].grade];
        assert.equal(png[25],6,id+' RGBA');
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size], id);
      }
    }
  }
  assert.deepEqual(found, authored);
  assert.equal(enemySpriteUrl('map4_ancient_dragon_den','unregistered_test_enemy'),undefined);
});

test('MAP4の全47種は図鑑と戦闘で同じ画像を使い、区分どおりの寸法で表示する', t => {
  const old = globalThis.document;
  t.after(() => { if (old === undefined) delete globalThis.document; else globalThis.document = old; });
  globalThis.document = { createElement: () => ({
    setAttribute(k, v) { this[k] = v; }, addEventListener() {}, append(img) { this.img = img; },
  }) };
  const files = new Map();
  for (const [site, node] of Object.entries(sites)) {
    if (!site.startsWith('map4_')) continue;
    const ids = [...node.sections.flatMap(s => s.pool), ...node.bounties.map(b => b.id),
      ...Object.values(node.fixedBattles).flatMap(b => b.enemies)];
    for (const id of new Set(ids)) {
      const size = sizeByGrade[enemies[id].grade];
      const { img } = battleEnemyArt(site, { monsterId: id });
      assert.equal(img.src, monsterSpriteUrl(id), id);
      assert.deepEqual([img.width, img.height, img['data-art-size']], [size, size, size], id);
      const png = readFileSync(new URL(img.src));
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [size, size, 6], id);
      files.set(id, png.toString('base64'));
    }
  }
  assert.equal(files.size, 47);
  assert.equal(new Set(files.values()).size, 47);
});
