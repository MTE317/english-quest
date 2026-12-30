import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAGIC_STONE_UNIQUE_MATERIALS as materials } from '../js/magic-stone-unique-data.js';
import { MAGIC_STONE_RECIPES as recipes } from '../js/magic-stone-recipe-data.js';
import { materialIcon, materialIconKey, spriteIcon } from '../js/ui/item-icons.js';
import { magicMaterialPresentation } from '../js/ui/magic-material-disclosure.js';

test('固有素材233件は49枠を共有し、等級と光条で60通りを描き分ける', t => {
  const png = readFileSync(new URL('../art/items/unique-materials.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 7 * 64);
  assert.equal(png.readUInt32BE(20), 7 * 64);
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  globalThis.document = {createElement: () => ({setAttribute(k, v) { this[k] = v; }})};
  const positions = new Map(), appearances = new Map();
  for (const row of materials) {
    const {id, name, tier, minStar} = row;
    const motif = name.split('の').at(-1);
    const icon = materialIcon(row);
    assert.equal(materialIconKey(null, id), id);
    assert.equal(spriteIcon(materialIconKey(id)).style, icon.style);
    assert.match(icon.style, /unique-materials\.png/);
    assert.equal(icon['data-material-tier'], tier);
    const shine = minStar >= 11 && ['魔晶', '秘晶'].includes(motif);
    assert.equal('data-material-shine' in icon, shine, id);
    if (positions.has(motif)) assert.equal(positions.get(motif), icon.style, id);
    positions.set(motif, icon.style);
    appearances.set(id, [icon.style, tier, shine].join('|'));
  }
  assert.equal(appearances.size, 233);
  assert.equal(positions.size, 49);
  assert.equal(new Set(positions.values()).size, 49);
  assert.equal(new Set(appearances.values()).size, 60);
  for (const {itemId, options} of recipes) {
    const ids = new Set(options.flat().map(m => m.id).filter(id => id.startsWith('ms_unique_')));
    for (const id of ids) assert.ok(appearances.has(id), id);
    // 同じ素材モチーフ・等級のアイコンは共有可。素材IDと名称で区別する。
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
