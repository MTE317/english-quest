import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAGIC_STONE_UNIQUE_MATERIALS as materials } from '../js/magic-stone-unique-data.js';
import { MAGIC_STONE_RECIPES as recipes } from '../js/magic-stone-recipe-data.js';
import { materialIcon, materialIconKey, spriteIcon } from '../js/ui/item-icons.js';
import { magicMaterialPresentation } from '../js/ui/magic-material-disclosure.js';

test('固有素材233件のうち魔晶・霊核・秘晶130件は個別絵を使い、全件で等級の点や光条を付けない', t => {
  const png = readFileSync(new URL('../art/items/unique-materials.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 7 * 64);
  assert.equal(png.readUInt32BE(20), 7 * 64);
  const crystals = readFileSync(new URL('../art/items/unique-crystals.png', import.meta.url));
  assert.equal(crystals.readUInt32BE(16), 13 * 64);
  assert.equal(crystals.readUInt32BE(20), 10 * 64);
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  globalThis.document = {createElement: () => ({setAttribute(k, v) { this[k] = v; }})};
  const positions = new Map(), materialIds = new Set();
  const crystalSlots = new Set();
  const counts = {魔晶: 0, 霊核: 0, 秘晶: 0};
  const samples = new Map([
    ['ニクテルの魔晶', 0], ['鉄牙のボルガの霊核', 24], ['ゼオンの魔晶', 48],
    ['虚面のゼルナの霊核', 81], ['朽門の騎士の秘晶', 84], ['戦王アーヴェルの秘晶', 129],
  ]);
  for (const row of materials) {
    const {id, name} = row;
    const motif = name.split('の').at(-1);
    const icon = materialIcon(row);
    assert.equal(materialIconKey(null, id), id);
    assert.equal(spriteIcon(materialIconKey(id)).style, icon.style);
    assert.equal(icon['data-item-icon'], id);
    assert.equal('data-material-tier' in icon, false, id);
    assert.equal('data-material-shine' in icon, false, id);
    if (Object.hasOwn(counts, motif)) {
      counts[motif]++;
      assert.match(icon.style, /unique-crystals\.png/);
      assert.match(icon.style, /background-size:416px 320px/);
      const [, x, y] = icon.style.match(/background-position:(-?\d+)px (-?\d+)px/);
      const col = (0 - x) / 32, line = (0 - y) / 32;
      assert.ok(Number.isInteger(col) && col >= 0 && col < 13, id);
      assert.ok(Number.isInteger(line) && line >= 0 && line < 10, id);
      const slot = line * 13 + col;
      if (samples.has(name)) assert.equal(slot, samples.get(name), name);
      assert.ok(!crystalSlots.has(slot), id);
      crystalSlots.add(slot);
    } else {
      assert.match(icon.style, /unique-materials\.png/);
      if (positions.has(motif)) assert.equal(positions.get(motif), icon.style, id);
      positions.set(motif, icon.style);
    }
    materialIds.add(id);
  }
  assert.equal(materialIds.size, 233);
  assert.deepEqual(counts, {魔晶: 57, 霊核: 27, 秘晶: 46});
  assert.equal(crystalSlots.size, 130);
  assert.equal(positions.size, 46);
  assert.equal(new Set(positions.values()).size, 46);
  for (const {itemId, options} of recipes) {
    const ids = new Set(options.flat().map(m => m.id).filter(id => id.startsWith('ms_unique_')));
    for (const id of ids) assert.ok(materialIds.has(id), id);
    // 同じ素材モチーフのアイコンは共有可。素材IDと名称で区別する。
    assert.equal(new Set(materials.filter(m=>ids.has(m.id)).map(m=>m.name)).size, ids.size, itemId);
  }
  assert.equal(materialIconKey('ms_unique_low_unknown'), 'material');
  assert.equal(materialIconKey('ms_catalyst_blade'), 'equipment-magic-stone');
  assert.equal(materialIconKey('ms_core_high'), 'ms_core_high');
  assert.equal(materialIconKey('ms_imprint_elem_fire'), 'imprint_stone_element_fire');
});

test('未確認の固有素材は共通アイコン。入手履歴か所持数があれば個別表示する', () => {
  const data = {materials: new Map(materials.map(row => [row.id, row]))};
  for (const {id, name} of materials) {
    assert.deepEqual(magicMaterialPresentation(data, {}, id),
      {iconId:'material', label:'未確認の固有素材', sites:[]});
    for (const game of [{discoveredMaterials:{[id]:true}}, {storage:{materials:{[id]:1}}}]) {
      assert.deepEqual(magicMaterialPresentation(data, game, id), {iconId:id, label:name, sites:[]});
    }
  }
});
