import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { affixV2CraftRating, effectFamily } from '../js/affix-rulebook-v2.js';
import { skillMp } from '../js/battle.js';
import { gearDef, makeGear, scytheSpellPower, spellPower, weaponPower } from '../js/character.js';
import { knownCraftMaterialSources } from '../js/craft-material-sources.js';
import { parseAmounts } from '../js/csv.js';
import { describeEffect } from '../js/equipment-effects.js';
import { weaponHandsForGeneration } from '../js/equipment-rulebook.js';
import { equipmentBaseMultiplier } from '../js/equipment-scaling.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { GameSession } from '../js/save.js';
import { canCraft, craft, craftAccess, enchant, reroll } from '../js/workshop.js';
import { MemoryStorage, readCsv, readJson, seededRng } from './helpers.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, path]) => [
  key, path.endsWith('.json') ? readJson(path) : readCsv(path).rows,
]));
raw.map1Crafting = readJson('map1_crafting.json');
raw.worldEnemyRedesign = readJson('world_enemy_redesign.json');
const data = buildGameData(raw);
const previous = buildGameData({ ...raw, weaponCrafting: null });
const newGame = () => createNewGame(data, defaultPartySpecs(data));

function materialsFor(recipe, star = 3) {
  return recipe.genericMaterials
    ? { [`essence_ice_${Math.ceil(star / 3)}`]: 1 }
    : Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
}

test('#405の全130本を工房Lv1の初期セーブで、指定の費用・素材・固定効果・6枠で製作する', () => {
  const text = readFileSync(new URL('../../docs/design/star2-star3-weapon-redesign.md', import.meta.url), 'utf8');
  const rows = text.split('\n').filter(row => /^\| [23] \| (既存|新規) \|/.test(row));
  const earlyIds = [...data.weaponCrafting.keys()].filter(id => data.equipment.get(id).star <= 3);
  assert.equal(earlyIds.length, 130);
  assert.equal(rows.length, 130);
  const game = newGame();
  assert.equal(game.facilities.workshop, 1);
  const counts = new Map();
  const plains = new Set();
  for (const row of rows) {
    const [star, group, name, hands, expectedEffects, expectedMaterials, price, code] = row.slice(2, -2).split(' | ');
    const id = code.slice(1, -1);
    const def = data.equipment.get(id);
    assert.equal(def.slot, 'weapon', id);
    assert.equal(def.star, Number(star), id);
    assert.equal(weaponHandsForGeneration(data, def), hands === '片手' ? 1 : 2, id);
    assert.equal(previous.equipment.has(id), group === '既存', id);
    const { recipe, requiredLevel, unlocked, requirement } = craftAccess(data, def, 1, game);
    assert.equal(requiredLevel, null, id);
    assert.equal(unlocked, true, id);
    assert.equal(requirement, undefined, id);
    assert.equal(recipe.gold, Number(price.replaceAll(',', '')), id);
    const stock = materialsFor(recipe);
    assert.equal(recipe.genericMaterials ? '第1段階のエッセンス ×1（種類不問）'
      : Object.entries(stock).map(([mat, count]) => data.materials.get(mat).name + ' ×' + count).join('・'), expectedMaterials, id);
    game.gold = recipe.gold;
    game.storage.materials = { ...stock };
    craft(data, game, def, seededRng(17));
    const item = game.storage.gear.pop();
    const actual = gearDef(data, item);
    assert.equal(actual.name, name, id);
    const fixed = Object.entries(actual.intrinsicEffects).sort(([a], [b]) => a.localeCompare(b));
    const effects = [
      ...(actual.addedElement ? [data.elements.get(actual.addedElement).name + '属性追加'] : []),
      ...fixed.map(([key, value]) => describeEffect(data, key, value)),
    ].join('／');
    assert.equal(item.id, id);
    assert.equal(effects || 'プレーン（基礎倍率 ×1.21）', expectedEffects, id);
    assert.equal(item.craftBaseMultiplier, effects ? 1.10 : 1.21, id);
    if (!effects) {
      assert.equal(star, '3', id);
      assert.ok(!plains.has(def.kind), id);
      plains.add(def.kind);
    }
    assert.equal(new Set(Object.keys(item.affixes).map(effectFamily)).size, 6, id);
    for (const [key] of fixed) assert.equal(item.affixes[key], undefined, id);
    if (actual.addedElement) assert.equal(item.affixes['ELEMENT:' + actual.addedElement], undefined, id);
    assert.deepEqual(item.craftRating, affixV2CraftRating(data, actual, item.affixes, item.affixContext.workshopMultiplier), id);
    assert.deepEqual(item.craftPaidMaterials, stock, id);
    assert.deepEqual(game.storage.materials, {}, id);
    assert.equal(game.gold, 0, id);
    const pair = counts.get(def.kind) ?? [0, 0];
    pair[Number(star) - 2]++;
    counts.set(def.kind, pair);
  }
  assert.equal(plains.size, 16);
  assert.equal(counts.size, 16);
  for (const [kind, pair] of counts) assert.deepEqual(pair, [['hammer', 'staff'].includes(kind) ? 5 : 4, 4], kind);
});

test('銀系は第1段階のエッセンス1個と1,200Gを要求し、防具の進行条件は維持する', () => {
  const game = newGame();
  const silver = data.equipment.get('sword_t6');
  game.gold = 1200;
  game.storage.materials = { essence_ice_2: 3, wolf_mat: 3 };
  assert.equal(canCraft(data, game, silver), false);
  const snapshot = structuredClone(game);
  assert.throws(() => craft(data, game, silver), /第1段階のエッセンス/);
  assert.deepEqual(game, snapshot);
  game.storage.materials.essence_wind_1 = 1;
  game.gold = 1199;
  assert.equal(canCraft(data, game, silver), false);
  game.gold++;
  assert.equal(canCraft(data, game, silver), true);
  for (const id of ['resist_s5_elem_res_dark', 'heavy_head_t12']) {
    const access = craftAccess(data, data.equipment.get(id), 1, game);
    assert.deepEqual(access, craftAccess(previous, previous.equipment.get(id), 1, game));
    assert.equal(access.unlocked, false, id);
  }
});

test('★4・★5の123本は工房Lv1で製作でき、拡張用の仮枠6本は製作やドロップの対象外', () => {
  const game = newGame();
  assert.equal(game.facilities.workshop, 1);
  const counts = new Map();
  const plainKinds = new Set();
  for (const [id, recipe] of data.weaponCrafting) {
    const def = data.equipment.get(id);
    if (def.star < 4) continue;
    assert.deepEqual(craftAccess(data, def, 1, game), { recipe, requiredLevel: null, unlocked: true }, id);
    const stock = materialsFor(recipe, def.star);
    game.gold = recipe.gold;
    game.storage.materials = { ...stock };
    craft(data, game, def, seededRng(21));
    const item = game.storage.gear.pop();
    const actual = gearDef(data, item);
    const fixed = Object.keys(actual.intrinsicEffects);
    assert.equal(item.id, id);
    assert.equal(new Set(Object.keys(item.affixes).map(effectFamily)).size, 6, id);
    assert.deepEqual(item.craftRating, affixV2CraftRating(data, actual, item.affixes, item.affixContext.workshopMultiplier), id);
    assert.deepEqual(item.craftPaidMaterials, stock, id);
    assert.deepEqual(game.storage.materials, {}, id);
    assert.equal(game.gold, 0, id);
    if (recipe.genericMaterials) {
      assert.equal(def.star, 5, id);
      assert.equal(recipe.gold, 3800, id);
      assert.equal(item.craftBaseMultiplier, 1.21, id);
      assert.ok(!actual.addedElement && fixed.length === 0, id);
      assert.ok(!plainKinds.has(def.kind), id);
      plainKinds.add(def.kind);
    } else {
      assert.equal(item.craftBaseMultiplier, 1.10, id);
      assert.ok(actual.addedElement || fixed.length > 0, id);
    }
    for (const key of fixed) assert.equal(item.affixes[key], undefined, id);
    if (actual.addedElement) assert.equal(item.affixes['ELEMENT:' + actual.addedElement], undefined, id);
    const pair = counts.get(def.kind) ?? [0, 0];
    pair[def.star - 4]++;
    counts.set(def.kind, pair);
  }

  const reserved = raw.weaponCrafting.pending;
  assert.equal(reserved.length, 6);
  assert.equal(new Set(reserved.map(row => row.pendingMaterial.id)).size, 6);
  const pendingKinds = new Set();
  for (const { weapon: [id, , kind, star], pendingMaterial, materials } of reserved) {
    assert.equal(star, 5, id);
    assert.ok(!pendingKinds.has(kind), kind);
    pendingKinds.add(kind);
    assert.equal(data.equipment.has(id), false, id);
    assert.equal(data.individualEquipment.definitions.has(id), false, id);
    assert.equal(data.weaponCrafting.has(id), false, id);
    assert.equal(data.materials.has(pendingMaterial.id), false, id);
    assert.deepEqual(parseAmounts(materials).filter(part => !data.materials.has(part.id)),
      [{ id: pendingMaterial.id, count: 1 }], id);
  }
  assert.equal(plainKinds.size, 16);
  assert.equal(counts.size, 16);
  for (const [kind, pair] of counts) assert.deepEqual(pair, [kind === 'spear' ? 5 : 4, pendingKinds.has(kind) ? 3 : 4], kind);
});

test('★4・★5の新規公開レシピ46件は、同じ★以下の現行遠征で素材を集められる', () => {
  const sites = data.worldRoutes.nodes.filter(node => !node.pending);
  const ranks = new Map(sites.map(node => [node.name, node.rank]));
  const explored = {
    cleared: Object.fromEntries(sites.map(node => [node.id, 1])),
    worldJourney: { visited: sites.map(node => node.key) },
    catalog: { monsters: [...data.monsters.keys()] },
  };
  const additions = raw.weaponCrafting.weapons.filter(([, , , star]) => star === 4 || star === 5);
  assert.equal(additions.length, 46);
  for (const [id, , , star] of additions) {
    const recipe = data.weaponCrafting.get(id);
    for (const { id: material } of parseAmounts(recipe.materials)) {
      assert.ok(knownCraftMaterialSources(data, explored, material).some(site => ranks.get(site.name) <= star),
        `${id}: ${material}`);
    }
  }
});

test('月鋼の剣の製作費・素材と黒騎士の誓剣の個別基礎値が保存・再付与後にも反映される', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  const game = session.game;
  const plain = data.equipment.get('sword_t10');
  game.gold = 3800;
  game.storage.materials = { essence_ice_1: 2, essence_ice_3: 2 };
  assert.equal(canCraft(data, game, plain), false);
  game.storage.materials.essence_wind_2 = 1;
  game.gold = 3799;
  assert.equal(canCraft(data, game, plain), false);
  game.gold++;
  craft(data, game, plain, seededRng(23));
  assert.deepEqual(game.storage.materials, { essence_ice_1: 2, essence_ice_3: 2 });

  const oathblade = data.equipment.get('u_oathblade');
  const former = { ...makeGear(game, oathblade.id, { effectSchema: 2, enh: 4 }), crafted: true, craftWeaponBase: 315 };
  game.storage.gear.push(former);
  const { recipe } = craftAccess(data, oathblade, 1, game);
  game.gold = recipe.gold;
  game.storage.materials = materialsFor(recipe, 5);
  craft(data, game, oathblade, seededRng(25));
  session.save();

  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  normalizeGame(data, resumed.game);
  const [moonsteel, oldOathblade, made] = resumed.game.storage.gear.slice(-3);
  assert.equal(moonsteel.craftBaseMultiplier, 1.21);
  assert.equal(oldOathblade.enh, 4);
  assert.equal(gearDef(data, oldOathblade).weaponBase, 315);
  assert.deepEqual(gearDef(data, oldOathblade).intrinsicEffects, {});
  assert.equal(gearDef(data, made).weaponBase, 315);
  assert.equal(equipmentBaseMultiplier(data, gearDef(data, made), made), 1.10);
  assert.deepEqual(gearDef(data, made).intrinsicEffects, { 'ELEM_RES:dark': 14 });
  resumed.game.gold = 100000;
  resumed.game.storage.materials.enchant_powder = 100;
  enchant(data, resumed.game, made, null, seededRng(31));
  assert.equal(gearDef(data, made).weaponBase, 315);
  assert.deepEqual(gearDef(data, made).intrinsicEffects, { 'ELEM_RES:dark': 14 });
});

test('既存個体の性能と新規製作品の固定効果・倍率が保存や再付与で混ざらない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const before = createNewGame(previous, defaultPartySpecs(previous));
  before.cleared = { map1_valley: 1 };
  before.facilities.workshop = 3;
  for (const id of ['sword_t6', 'cr2_hammer']) {
    const def = previous.equipment.get(id);
    const { recipe } = craftAccess(previous, def, 3, before);
    before.gold = recipe.gold;
    before.storage.materials = materialsFor(recipe);
    craft(previous, before, def, seededRng(17));
  }
  const old = structuredClone(before.storage.gear.slice(-2));
  assert.equal(equipmentBaseMultiplier(previous, gearDef(previous, old[0]), old[0]), 1);
  assert.deepEqual(gearDef(previous, old[1]).intrinsicEffects, { 'STATUS_ON_HIT:stun': 8 });
  session.startNew(before);
  const game = session.game;
  for (const id of ['sword_t6', 'cr2_hammer', 'w2_dagger_spark']) {
    const def = data.equipment.get(id);
    const { recipe } = craftAccess(data, def, 1, game);
    game.gold = recipe.gold;
    game.storage.materials = materialsFor(recipe);
    craft(data, game, def, seededRng(17));
  }
  session.save();
  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  normalizeGame(data, resumed.game);
  const [oldSilver, oldHammer, silver, hammer, dagger] = resumed.game.storage.gear.slice(-5);
  assert.deepEqual([oldSilver, oldHammer], old);
  assert.equal(equipmentBaseMultiplier(data, gearDef(data, oldSilver), oldSilver), 1);
  assert.deepEqual(gearDef(data, oldHammer).intrinsicEffects, { 'STATUS_ON_HIT:stun': 8 });
  assert.equal(equipmentBaseMultiplier(data, gearDef(data, silver), silver), 1.21);
  assert.deepEqual(gearDef(data, hammer).intrinsicEffects, { 'TYPE_BONUS:golem': 15 });
  assert.equal(gearDef(data, dagger).addedElement, 'thunder');
  for (const item of [silver, hammer, dagger]) {
    resumed.game.gold = 100000;
    resumed.game.storage.materials.enchant_powder = 100;
    enchant(data, resumed.game, item, null, seededRng(31));
    const key = Object.keys(item.affixes).find(key => data.affixV2.registry.get(key).numeric);
    assert.ok(key);
    reroll(data, resumed.game, item, key, seededRng(65));
    assert.equal(Object.keys(item.affixes).length, 6, item.id);
  }
  assert.equal(silver.craftBaseMultiplier, 1.21);
  assert.deepEqual(gearDef(data, hammer).intrinsicEffects, { 'TYPE_BONUS:golem': 15 });
  assert.equal(gearDef(data, dagger).addedElement, 'thunder');
});

test('基礎倍率は武器威力・魔法補助・鎌術に一度だけ掛かり、鋼の剣のMP節約が働く', () => {
  const game = newGame();
  const member = game.party[0];
  for (const [id, power] of [
    ['sword_t6', (unit, gear) => weaponPower(data, unit, gear)],
    ['staff_t6', (unit, gear) => spellPower(data, unit, gear)],
    ['scythe_t6', unit => scytheSpellPower(data, unit)],
  ]) {
    const def = data.equipment.get(id);
    game.gold = 1200;
    game.storage.materials = { essence_wind_1: 1 };
    craft(data, game, def, seededRng(23));
    const plain = game.storage.gear.pop();
    const featured = { ...makeGear(game, id, { effectSchema: 2 }), crafted: true };
    member.equip.weapon = featured;
    const normal = power(member, featured);
    member.equip.weapon = plain;
    assert.ok(normal > 0 && Math.abs(power(member, plain) / normal - 1.1) < 1e-9, id);
  }
  member.lv = 10;
  member.equip.weapon = makeGear(game, 'sword_t4', { effectSchema: 2 });
  const skill = data.skills.get('warrior_A01');
  assert.equal(skillMp(data, member, skill), 4);
  game.gold = 1600;
  game.storage.materials = { essence_humanoid_demon_1: 2 };
  craft(data, game, data.equipment.get('sword_t4'), seededRng(23));
  member.equip.weapon = game.storage.gear.pop();
  assert.equal(skillMp(data, member, skill), 3);
});
