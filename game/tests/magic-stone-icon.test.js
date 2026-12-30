import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { magicStoneCatalog } from '../js/magic-stone-catalog.js';
import { magicStoneIcon, STONE_ICON_IDS } from '../js/ui/magic-stone-icon.js';

test('魔石の画像はマスター全66系統と一対一で、1枠64pxの11列×6行', () => {
  const ids = magicStoneCatalog.listEffects().map(effect => effect.id);
  assert.deepEqual([...STONE_ICON_IDS].sort(), ids.sort());
  const png = readFileSync(new URL('../art/items/magic-stones.png', import.meta.url));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 11 * 64);
  assert.equal(png.readUInt32BE(20), 6 * 64);
});

test('全品の武器系統・等級違いは同じ効果の絵を共有し、未対応品には汎用絵を使う', t => {
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  globalThis.document = { createElement: () => ({ setAttribute(k,v) { this[k] = v; } }) };
  const positions = new Map();
  for (const item of magicStoneCatalog.listItems()) {
    const icon = magicStoneIcon(item);
    assert.equal(icon['data-stone-effect'], item.effectId);
    assert.equal(icon['aria-hidden'], 'true');
    if (positions.has(item.effectId)) assert.equal(positions.get(item.effectId), icon.style);
    positions.set(item.effectId, icon.style);
  }
  assert.equal(new Set(positions.values()).size, 66);
  assert.equal(magicStoneIcon(null)['data-item-icon'], 'equipment-magic-stone');
});
