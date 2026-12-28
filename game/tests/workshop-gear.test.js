import { affixV4Active, isAffixV4Gear } from '../js/affix-design-v4.js';
import * as rarityFirst from '../js/rarity-first.js';
import { readLegacyRulesJson } from './helpers.js';
import { facilityLevel } from '../js/facilities.js';
import * as individual from '../js/individual-equipment.js';
import * as affix from '../js/affix-rulebook-v2.js';
import { essenceWeight } from '../js/essences.js';
import { gearRarity, gearRarityLabel } from '../js/equipment-scaling.js';
import { storagePage, STORAGE_PAGE_SIZE } from '../js/storage-list.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { weaponHands } from '../js/dual-wield.js';
import { SLOTS, gearAffixValue, gearFixedEffects, makeGear, SLOT_LABEL } from '../js/character.js';
import { equipmentBaseRows } from '../js/equipment-picker-model.js';
import { isRecipeUnlocked } from '../js/recipe-unlocks.js';
import { craftAccess, enhance, enhanceQuote, dismantle, dismantlePowder, dismantleMany, bulkDismantleTargets, bulkDismantleYield, dismantleRewardLines, bulkDismantleText, enchant, enchantDefinition, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { stoneRequirement, availableStones, starStoneActive, starStonePlan, dismantleFragment, stoneFragmentId, STONE_STAGES, ENCHANT_POWDER_ID, enchantPowderCost } from '../js/workshop-materials.js';
import { numericEffect, rerollBlockReason, enchantCost } from '../js/enchantment-roll.js';
import { describeEffect, effectDisplay, effectLabel } from '../js/equipment-effects.js';
import { readCsv, readJson } from './helpers.js';

const data = buildGameData(Object.fromEntries(Object.entries(GAME_FILES).map(([key, name]) =>
  [key, name.endsWith('.json') ? readLegacyRulesJson(name) : readCsv(name).rows])));
const source = readFileSync(new URL('../verification/legacy-adventure-v3/facility-view.js', import.meta.url), 'utf8');
const catalogSource = source.slice(source.indexOf('function focusSelectedRecipe'), source.indexOf('function brewCostRows'));
const workshopSource = catalogSource + source.slice(source.indexOf('export function workshopView'))
  .replace('export function', 'function');
const nodes = root => [root, ...(root.children ?? []).flatMap(nodes)];
const text = root => typeof root === 'object' ? (root.children ?? []).map(text).join('') : String(root);
function view(game, selection = { tab: 'gear' }) {
  const el = (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.flat(Infinity).filter(c => c != null && c !== false), querySelector: () => null, addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; } });
  const context = vm.createContext({
    ...affix, ...individual, ...rarityFirst, affixV4Active, isAffixV4Gear, essenceWeight, gearAffixValue, gearFixedEffects, equipmentBaseRows, gearRarity, gearRarityLabel, storagePage, STORAGE_PAGE_SIZE, SLOT_LABEL, isRecipeUnlocked, catalogPagination: () => null,
    el, render: (root, ...children) => { root.children = children.flat(Infinity).filter(c => c != null && c !== false); },
    btn: (label, onclick, disabled = false) => el('button', { onclick, disabled }, label),
    SLOTS, weaponHands, portraitIcon: () => null, armorIcon: () => null, equipmentIcon: () => null, uiIcon: () => null,
    intrinsicEffectLines: () => [], equipmentAffixRating: () => undefined, effectDisplay, effectLabel, describeEffect,
    equipmentEffectLine: ({label, amount}) => el('span', {}, label, amount),
    craftAccess, enhance, enhanceQuote, dismantle, dismantlePowder, dismantleMany, bulkDismantleTargets, bulkDismantleYield, dismantleRewardLines, bulkDismantleText, enchant, enchantDefinition, reroll, stoneRequirement, availableStones, starStoneActive, starStonePlan, dismantleFragment, stoneFragmentId, STONE_STAGES, ENCHANT_POWDER_ID, enchantPowderCost, numericEffect, rerollBlockReason, enchantCost,
    panel: (...children) => el('details', {}, ...children), option: (label, value) => el('option', { value }, label),
    enchantFamilies: () => [], facilityLevel, uniqueCandidates: () => [],
    confirm: () => true,
  });
  vm.runInContext(workshopSource, context);
  return context.workshopView(data, game, fn => fn(game), () => () => 0, selection);
}
function fresh() {
  const game = createNewGame(data, ['warrior', 'knight', 'black_mage', 'white_mage', 'thief', 'bard']
    .map(job => ({ name: job, job, icon: 'x' })));
  game.gold = 100000;
  game.storage.gear = [];
  game.storage.materials = { enhancement_stone_1: 10 };
  for (const member of game.party) {
    for (const slot of Object.keys(member.equip)) {
      const kind = slot === 'offhand' ? 'weapon' : slot.startsWith('accessory') ? 'accessory' : slot;
      const def = [...data.equipment.values()].filter(d => d.slot === kind).sort((a, b) => a.itemLv - b.itemLv)[0];
      member.equip[slot] = makeGear(game, def.id);
    }
  }
  return game;
}
const button = (root, label) => nodes(root).find(n => n.tag === 'button' && (label === '分解する' ? text(n).startsWith(label) : text(n) === label));

test('工房は全員の装備中アイテムを表示し、外さずに強化でき、分解操作を出さない', () => {
  const game = fresh();
  // 武器・副手・防具・装飾品を含め、全員のすべての装備枠を確認する。
  for (const member of game.party) {
    for (const [slot, item] of Object.entries(member.equip)) {
      if (!item) continue;
      game.storage.materials.enhancement_stone_1 = 10;
      const root = view(game, { tab: 'gear', gear: item.uid });
      assert.ok(button(root, '装備強化'));
      assert.ok(text(root).includes(`${member.name}：装備中`));
      assert.equal(button(root, '分解する'), undefined);
      if (slot.startsWith('accessory')) {
        assert.equal(button(root, '強化する').attrs.disabled, true);
        assert.match(text(root), /強化で上がる性能がありません/);
        continue;
      }
      const before = item.enh, gold = game.gold;
      button(root, '強化する').attrs.onclick();
      assert.equal(item.enh, before + 1);
      assert.equal(member.equip[slot], item);
      assert.equal(game.storage.gear.length, 0);
      assert.equal(game.storage.materials.enhancement_stone_1, 10 - stoneRequirement(data, before).count);
      assert.ok(game.gold < gold);
      const saved = structuredClone(game);
      assert.throws(() => dismantle(data, game, item), /所持品/);
      assert.deepEqual(game, saved);
    }
  }
});

test('所持品と装備中の同じ種類を区別し、選び直した所持品の現物だけを分解する', () => {
  const game = fresh();
  const equipped = game.party[0].equip.weapon;
  const stored = makeGear(game, equipped.id);
  game.storage.gear.push(stored);
  const selection = { tab: 'dismantle', gear: equipped.uid };
  const root = view(game, selection);
  assert.equal(button(root, '分解する'), undefined);
  const storedButton = nodes(root).find(n => n.attrs?.['data-workshop-item'] === String(stored.uid));
  assert.ok(text(storedButton).includes('所持品'));
  storedButton.attrs.onclick();
  assert.equal(selection.gear, stored.uid);
  button(root, '分解する').attrs.onclick();
  button(root, '1個を分解する').attrs.onclick();
  assert.equal(game.storage.gear.length, 0);
  assert.equal(game.party[0].equip.weapon, equipped);
  assert.equal(game.storage.materials.enhancement_stone_1, 10);
  assert.equal(game.storage.materials[stoneFragmentId(1)], 1);
});

test('所持品が空でも装備中のアイテムを初期選択し、所持装備がなければ空表示する', () => {
  const game = fresh();
  const selection = { tab: 'gear', gear: 'removed' };
  assert.ok(button(view(game, selection), '強化する'));
  assert.ok(game.party.some(m => Object.values(m.equip).some(item => item?.uid === selection.gear)));
  game.party.forEach(m => { m.equip = {}; });
  const root = view(game, selection);
  assert.ok(text(root).includes('対象の装備がありません。'));
  assert.equal(button(root, '強化する'), undefined);
});

for (const slot of ['weapon', 'head', 'accessory1']) {
  test(`装備中の${slot}を外さず全再付与・数値再抽選でき、費用を消費する`, () => {
    const game = fresh(), member = game.party[0], item = member.equip[slot];
    item.rarity = 'rare';
    const stat = slot === 'head' ? 'DEF' : 'STR';
    item.affixes = { [stat]: 999 };
    game.storage.materials[ENCHANT_POWDER_ID] = 5;
    const otherGear = makeGear(game, item.id, { affixes: { STR: 123 } });
    game.storage.gear.push(otherGear);
    const savedOther = structuredClone(otherGear);
    const price = enchantCost(data, data.equipment.get(item.id));
    const gold = game.gold;
    const root = view(game, { tab: 'enchant', gear: item.uid });
    assert.ok(text(root).includes(`${price} G・エンチャント粉 5/4個`));
    const full = button(root, 'すべて再抽選する');
    assert.ok(full && !full.attrs.disabled);
    full.attrs.onclick();
    assert.notEqual(item.affixes[stat], 999);
    assert.ok(Object.keys(item.affixes).length > 0);
    assert.equal(game.gold, gold - price);
    assert.equal(game.storage.materials[ENCHANT_POWDER_ID], 1);
    assert.equal(member.equip[slot], item);
    assert.deepEqual(otherGear, savedOther);
    // 数値再抽選は種類と装備先を維持する。
    item.affixes = { [stat]: 999 };
    const rerollRoot = view(game, { tab: 'enchant', gear: item.uid });
    const valuePrice = enchantCost(data, data.equipment.get(item.id), 'value');
    assert.ok(text(rerollRoot).includes(`${valuePrice} G・粉1個`));
    const numeric = nodes(rerollRoot).find(n => n.tag === 'button' && text(n).includes('の数値を引き直す'));
    assert.ok(numeric && !numeric.attrs.disabled);
    numeric.attrs.onclick();
    assert.deepEqual(Object.keys(item.affixes), [stat]);
    assert.notEqual(item.affixes[stat], 999);
    assert.equal(game.gold, gold - price - valuePrice);
    assert.equal(game.storage.materials[ENCHANT_POWDER_ID] ?? 0, 0);
    assert.equal(member.equip[slot], item);
    assert.equal(button(rerollRoot, '分解する'), undefined);
    assert.deepEqual(otherGear, savedOther);
  });
}

test('再付与と数値再抽選は個別の粉必要数で有効・無効を分ける', () => {
  for (const [gold, powder, fullDisabled, valueDisabled] of [
    [0, 4, true, true],
    [100000, 0, true, true],
    [100000, 1, true, false],
    [100000, 2, true, false],
    [100000, 3, true, false],
    [100000, 4, false, false],
  ]) {
    const game = fresh(), item = game.party[0].equip.weapon;
    item.affixes = { STR: 2 };
    game.gold = gold;
    game.storage.materials[ENCHANT_POWDER_ID] = powder;
    const root = view(game, { tab: 'enchant', gear: item.uid });
    const full = button(root, 'すべて再抽選する');
    const numeric = nodes(root).find(n => n.tag === 'button' && text(n).includes('の数値を引き直す'));
    assert.equal(full.attrs.disabled, fullDisabled);
    assert.equal(numeric.attrs.disabled, valueDisabled);
    const before = structuredClone(game);
    if (fullDisabled) assert.throws(() => full.attrs.onclick());
    if (valueDisabled) assert.throws(() => numeric.attrs.onclick());
    assert.deepEqual(game, before);
  }
});

test('レアリティに応じた欠片を分解で得る', () => {
  const game = fresh();
  for (const [rarity, [stage, quantity]] of Object.entries({
    common: [1, 1], uncommon: [2, 1], rare: [2, 1], epic: [2, 1], legendary: [2, 1], artifact: [2, 2], origin: [2, 3], unique: [1, 2],
  })) {
    const gear = makeGear(game, game.party[0].equip.weapon.id, { rarity, affixes: {} });
    game.storage.gear.push(gear);
    const before = game.storage.materials[stoneFragmentId(stage)] ?? 0;
    dismantle(data, game, gear);
    assert.equal(game.storage.materials[stoneFragmentId(stage)], before + quantity, rarity);
  }
  assert.equal(game.storage.materials.enhancement_stone_1, 10);
  assert.equal(game.storage.materials.enchant_powder ?? 0, 0);
  assert.equal(Object.keys(game.storage.materials).some(id => id.startsWith('fragment_')), false);
});

test('欠片3個を石1個として使用。石を優先し、不足なら状態を変えない', () => {
  const game = fresh();
  const gear = game.party[0].equip.weapon;
  game.storage.materials = { [stoneFragmentId(1)]: 3 };
  assert.equal(availableStones(game, stoneRequirement(data, 0)), 1);
  assert.equal(button(view(game, { tab: 'gear', gear: gear.uid }), '強化する').attrs.disabled, false);
  enhance(data, game, gear, () => 0);
  assert.equal(gear.enh, 1);
  assert.equal(game.storage.materials[stoneFragmentId(1)], undefined);
  game.storage.materials = { enhancement_stone_1: 1, [stoneFragmentId(1)]: 3 };
  enhance(data, game, gear, () => 0);
  assert.equal(gear.enh, 2);
  assert.equal(game.storage.materials.enhancement_stone_1, undefined);
  assert.equal(game.storage.materials[stoneFragmentId(1)], 3);
  enhance(data, game, gear, () => 0);
  const snapshot = structuredClone(game);
  assert.throws(() => enhance(data, game, gear, () => 0), /強化石・欠片が足りません/);
  assert.deepEqual(game, snapshot);
  assert.deepEqual(gear.enhancePaidFragments, {1:9});
});

test('旧欠片を新しい段階へ一度だけ移し、既存の完成石を維持する', () => {
  const game = fresh();
  game.storage.materials = { fragment_common: 2, fragment_rare: 3,
    fragment_legendary: 1, fragment_unique: 2, enhancement_stone_1: 4 };
  normalizeGame(data, game);
  assert.equal(game.storage.materials[stoneFragmentId(1)], 2);
  assert.equal(game.storage.materials[stoneFragmentId(3)], 3);
  assert.equal(game.storage.materials[stoneFragmentId(5)], 3);
  assert.equal(game.storage.materials.enhancement_stone_1, 4);
  assert.equal(game.storage.materials.fragment_common, undefined);
  const materials = structuredClone(game.storage.materials);
  normalizeGame(data, game);
  assert.deepEqual(game.storage.materials, materials);
});

test('まとめて分解：★とレアリティのチップで対象を選び、所持品だけを分解する', () => {
  const game = fresh();
  const def = [...data.equipment.values()].find(d => d.slot === 'weapon' && d.star === 1);
  const add = (rarity, enh = 0) => { const g = makeGear(game, def.id); g.rarity = rarity; g.enh = enh; game.storage.gear.push(g); return g; };
  const keep = add('rare'), plus = add('common', 3);
  add('common'); add('common');
  const selection = { tab: 'dismantle' };
  const chips = (root) => nodes(root).filter(n => n.tag === 'label' && n.attrs.class === 'bulk-chip');
  const chip = (root, label) => chips(root).find(n => text(n) === label).children.find(c => c.tag === 'input');
  let root = view(game, selection);
  assert.deepEqual(chips(root).map(text).filter(t => t.startsWith('★')), ['★1']);
  assert.equal(button(root, '0個をまとめて分解').attrs.disabled, true);
  chip(root, '★1').attrs.onchange({ target: { checked: true } });
  chip(root = view(game, selection), 'コモン').attrs.onchange({ target: { checked: true } });
  root = view(game, selection);
  assert.ok(text(root).includes('強化済みの1個は除いています'));
  const worn = game.party[0].equip.weapon;
  button(root, '2個をまとめて分解').attrs.onclick();
  button(root, '2個を分解する').attrs.onclick();
  assert.deepEqual(game.storage.gear, [keep, plus]);
  assert.equal(game.party[0].equip.weapon, worn);
  assert.equal(game.storage.materials.enhancement_stone_fragment_1, 2);
});

test('分解報酬では強化石の★と個数を「を」で区切る', () => {
  assert.equal(bulkDismantleText({ fragments: {}, stones: { enhancement_stone_star_1: 13 } }),
    '強化石 ★1を13個');
});
