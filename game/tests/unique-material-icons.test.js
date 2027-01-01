import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAGIC_STONE_UNIQUE_MATERIALS as materials } from '../js/magic-stone-unique-data.js';
import { MAGIC_STONE_RECIPES as recipes } from '../js/magic-stone-recipe-data.js';
import { materialIcon, materialIconKey, spriteIcon } from '../js/ui/item-icons.js';
import { magicMaterialPresentation } from '../js/ui/magic-material-disclosure.js';

test('全355種の固有素材に個別絵を割り当て、既存233種の配置と追加122種の区分を維持する', t => {
  const png = readFileSync(new URL('../art/items/unique-materials.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 7 * 64);
  assert.equal(png.readUInt32BE(20), 7 * 64);
  const crystals = readFileSync(new URL('../art/items/unique-crystals.png', import.meta.url));
  assert.equal(crystals.readUInt32BE(16), 13 * 64);
  assert.equal(crystals.readUInt32BE(20), 10 * 64);
  const extra = readFileSync(new URL('../art/items/unique-crystals-extra.png', import.meta.url));
  assert.equal(extra.readUInt32BE(16), 13 * 64);
  assert.equal(extra.readUInt32BE(20), 10 * 64);
  const trophies = readFileSync(new URL('../art/items/unique-trophies.png', import.meta.url));
  assert.equal(trophies.readUInt32BE(16), 10 * 64);
  assert.equal(trophies.readUInt32BE(20), 6 * 64);
  const original = globalThis.document;
  t.after(() => { globalThis.document = original; });
  globalThis.document = {createElement: () => ({setAttribute(k, v) { this[k] = v; }})};
  const positions = new Set(), materialIds = new Set();
  const originalSources = JSON.parse(readFileSync(new URL('../../docs/design/magic-stone-production-20261229/resolved.json', import.meta.url), 'utf8')).uniqueSources;
  const oldIds = new Set(originalSources.map(row => row.enemyId));
  const added = {魔晶: 0, 霊核: 0};
  const counts = {魔晶: 0, 霊核: 0, 秘晶: 0, 討伐証: 0, 証片: 0};
  const samples = new Map([
    ['スクルの魔晶', 0], ['ラメラの魔晶', 21], ['大鎌のカマバネの霊核', 22],
    ['ハイドパウチの霊核', 44], ['グレイクリスタの霊核', 72],
    ['クリオフィストの霊核', 99], ['シデラフェリスの霊核', 121],
    ['ニクテルの魔晶', 0], ['鉄牙のボルガの霊核', 24], ['ゼオンの魔晶', 48],
    ['虚面のゼルナの霊核', 81], ['朽門の騎士の秘晶', 84], ['戦王アーヴェルの秘晶', 129],
    ['アルミラージの討伐証', 0], ['底渦のナグラスの討伐証', 12], ['晶殻のガルドの討伐証', 24],
    ['結界霊マルディアの討伐証', 39], ['井守のグラムの証片', 40], ['灰竜バルークの証片', 49],
    ['巨戦将バルザークの証片', 58],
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
    if (Object.hasOwn(counts, motif)) counts[motif]++;
    const [, x, y] = icon.style.match(/background-position:(-?\d+)px (-?\d+)px/);
    const col = (0 - x) / 32, line = (0 - y) / 32;
    let sheet, columns, rows;
    if (!oldIds.has(row.enemyId)) {
      [sheet, columns, rows] = ['unique-crystals-extra', 13, 10];
      const slot = line * columns + col;
      assert.ok(['魔晶', '霊核'].includes(motif), id);
      assert.ok(motif === '魔晶' ? slot < 22 : slot >= 22 && slot < 122, id);
      added[motif]++;
    } else if (motif === '討伐証' || motif === '証片') {
      [sheet, columns, rows] = ['unique-trophies', 10, 6];
      const slot = line * columns + col;
      assert.ok(motif === '討伐証' ? slot < 40 : slot >= 40 && slot < 59, id);
    } else if (['魔晶', '霊核', '秘晶'].includes(motif)) {
      [sheet, columns, rows] = ['unique-crystals', 13, 10];
    } else {
      [sheet, columns, rows] = ['unique-materials', 7, 7];
      assert.ok(line * columns + col >= 5, id); // 最初の5枠は共通絵
    }
    assert.ok(icon.style.includes('/' + sheet + '.png'), id);
    assert.ok(icon.style.includes(`background-size:${columns * 32}px ${rows * 32}px;`), id);
    assert.ok(Number.isInteger(col) && col >= 0 && col < columns, id);
    assert.ok(Number.isInteger(line) && line >= 0 && line < rows, id);
    const slot = line * columns + col;
    if (samples.has(name)) assert.equal(slot, samples.get(name), name);
    const position = sheet + '/' + slot;
    assert.ok(!positions.has(position), id);
    positions.add(position);
    materialIds.add(id);
  }
  assert.equal(materialIds.size, 355);
  assert.deepEqual(counts, {魔晶: 79, 霊核: 127, 秘晶: 46, 討伐証: 40, 証片: 19});
  assert.equal(positions.size, 355);
  assert.deepEqual(added, {魔晶: 22, 霊核: 100});
  for (const {itemId, options} of recipes) {
    const ids = new Set(options.flat().map(m => m.id).filter(id => id.startsWith('ms_unique_')));
    for (const id of ids) assert.ok(materialIds.has(id), id);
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
