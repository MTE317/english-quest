import { fixedEquipmentRun } from '../js/fixed-equipment-acquisition.js';
import { weaponHands } from '../js/dual-wield.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gearRarity, gearRarityLabel } from '../js/equipment-scaling.js';

const source = readFileSync(new URL('../js/pages/party-page.js', import.meta.url), 'utf8');
const marker = "el('ul', { class: 'equipment-slots' },";
const start = source.indexOf(marker);
const end = source.indexOf('    equipmentPanel,', start);
assert.ok(start >= 0 && end > start);
const renderSlots = source.slice(start, end).trim().replace(/,$/, '');
const slots = ['weapon', 'offhand', 'head', 'body', 'arms', 'cloak', 'accessory1', 'accessory2'];
const ids = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin', 'unique'];
const names = ['コモン', 'アンコモン', 'レア', 'エピック', 'レジェンダリー', 'アーティファクト', 'オリジン'];

function render(equipment) {
  const selected = [], buttons = new Map();
  const data = { equipmentRules: { handsGenerations: { 1: { tome: 2 } } }, rarityTable: ids.slice(0, 7).map((id, i) => ({ id, name: names[i] })) };
  const context = vm.createContext({fixedEquipmentRun,
    session:{game:{}},data, weaponHands, SLOTS: slots, SLOT_LABEL: Object.fromEntries(slots.map(s => [s, s])),
    m: { equip: equipment, equipmentRulesGeneration: 1 }, gearRarity, gearRarityLabel,
    gearDef: (_data, gear) => ({ id: gear.id, slot: gear.slot }),
    gearLabel: gear => gear.id,
    equipmentIcon: () => null, armorIcon: () => null, slotIcons: {},
    equipmentPanel: { id: 'equipment-panel' }, slotButtons: buttons,
    selectSlot: slot => selected.push(slot),
    el: (tag, attrs, ...children) => ({
      tag,
      attrs: Object.fromEntries(Object.entries(attrs).filter(([, value]) => value != null && value !== false)),
      children: children.flat(Infinity),
    }),
  });
  const setup = source.slice(source.indexOf('const sharedWeapon ='), source.indexOf('function selectSlot(slot)', source.indexOf('const sharedWeapon =')));
  const tree = vm.runInContext(setup + '\n' + renderSlots, context);
  return { tree, buttons, selected };
}

test('装備中の全8枠は所持品と同じ7等級・旧未評価の属性を持ち、選択操作も維持する', () => {
  const equipment = Object.fromEntries(slots.map((slot, i) => [slot, { id: '装備'+i, rarity: ids[i] }]));
  const { buttons, selected } = render(equipment);
  assert.equal(buttons.size, 8);
  for (const [i, slot] of slots.entries()) {
    const button = buttons.get(slot);
    const label = names[i] ?? '未評価';
    assert.equal(button.attrs['data-rarity'], ids[i]);
    assert.equal(button.attrs.title, label);
    assert.match(button.attrs['aria-label'], new RegExp(label));
    assert.equal(button.children[1].children[0], '装備'+i);
    assert.equal(button.attrs['aria-controls'], 'equipment-panel');
    button.attrs.onclick();
  }
  assert.deepEqual(selected, slots);
});

test('未装備枠は通常色、旧セーブの等級未指定はコモン、製作評価は共通判定を使う', () => {
  const { buttons } = render({
    weapon: { id: '旧装備' },
    body: { id: '製作品', rarity: 'common', craftRating: { rarity: 'epic' } },
  });
  assert.equal(buttons.get('weapon').attrs['data-rarity'], 'common');
  assert.equal(buttons.get('body').attrs['data-rarity'], 'epic');
  for (const slot of slots.filter(s => !['weapon', 'body'].includes(s))) {
    const button = buttons.get(slot);
    assert.equal(button.attrs['data-rarity'], undefined);
    assert.equal(button.attrs.title, undefined);
    assert.equal(button.children[1].children[0], '未装備');
  }
});

test('装着枠のみを共通レアリティ色で着色し、選択枠とフォーカスを別に表示する', () => {
  const css = readFileSync(new URL('../css/equipment-slots.css', import.meta.url), 'utf8');
  assert.match(css, /\.equipment-slots button\[data-rarity\]\s*\{[^}]*border-color: var\(--gear-rarity-color/);
  assert.match(css, /\.equipment-slots button\[data-rarity\] \.equipment-slot-name\s*\{[^}]*color: color-mix/);
  assert.match(css, /\.equipment-slots button\[data-rarity\]\[aria-pressed="true"\]\s*\{[^}]*outline: 2px solid var\(--accent\)/);
  assert.match(css, /\.equipment-slots button\[data-rarity\]:focus-visible\s*\{[^}]*outline: 3px/);
});

test('両手武器はサブ装備にも名前と等級を表示し、装備データは増やさない', () => {
  const equipment = Object.freeze({ weapon: { id: 'tome', slot: 'weapon', rarity: 'rare' } });
  const { buttons } = render(equipment);
  const sub = buttons.get('offhand');
  assert.equal(sub.children[1].children[0], '【両手持ち】tome');
  assert.match(sub.attrs['aria-label'], /両手持ち/);
  assert.equal(sub.attrs['data-rarity'], 'rare');
  assert.equal(equipment.offhand, undefined);
});
