import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readJson } from './helpers.js';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

test('STEP7: public roster images resolve and new enemies have distinct 48px RGBA sprites', () => {
  const config = readJson('world_enemy_redesign.json');
  const paths = new Set();
  const contents = new Set();
  for (const [id, enemy] of Object.entries(config.enemies)) {
    const src = enemySpriteUrl('map1_grassland', id);
    assert.ok(src, id);
    const file = new URL(src);
    file.search = '';
    const buf = readFileSync(file);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', id);
    if (!enemy.newRewards) continue;
    assert.ok(!paths.has(file.href), id);
    paths.add(file.href);
    assert.ok(!contents.has(buf.toString('base64')), id);
    contents.add(buf.toString('base64'));
    assert.equal(buf.readUInt32BE(16), 48, id);
    assert.equal(buf.readUInt32BE(20), 48, id);
    assert.equal(buf[25], 6, id); // PNG truecolor with alpha
  }
  assert.equal(paths.size, 34);
  assert.equal(enemySpriteUrl('map1_grassland', 'unregistered-enemy'), undefined);
  assert.equal(enemySpriteUrl('region1_a', 'eq3_mantis'), undefined);
});
