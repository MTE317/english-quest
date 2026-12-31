import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adventureExplorationIcon } from '../js/ui/adventure-effects-view.js';

test('探索2種に32pxの独立した透過PNGを使い、既存の宝珠アイコンは置き換えない', t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: tag => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }) };
  t.after(() => { globalThis.document = previousDocument; });
  const expected = { monster: 'monster-search', discovery: 'dungeon-search' };
  const assets = [];
  for (const [key, filename] of Object.entries(expected)) {
    const icon = adventureExplorationIcon(key);
    assert.equal(icon.tag, 'img');
    assert.equal(icon.attrs['data-exploration-icon'], key);
    assert.equal(icon.attrs.alt, '');
    assert.equal(icon.attrs['aria-hidden'], 'true');
    assert.equal(icon.attrs.width, 32);
    assert.equal(icon.attrs.height, 32);
    const url = new URL(`../art/ui/${filename}.png`, import.meta.url);
    assert.equal(icon.attrs.src, url.href);
    const png = readFileSync(url);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 32);
    assert.equal(png.readUInt32BE(20), 32);
    assert.equal(png[24], 8);
    assert.equal(png[25], 6); // RGBA
    assets.push(png);
  }
  assert.notDeepEqual(assets[0], assets[1]);
  for (const key of ['bounty', 'offense', 'element_guard', 'status_guard', undefined, 'unknown'])
    assert.equal(adventureExplorationIcon(key), null);
});
