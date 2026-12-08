import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../sim/balance.mjs';
import { affixV2Material, commonAffixV2Candidates, isResistanceAffix } from '../js/affix-rulebook-v2.js';
import { allyElementMultiplier, allyStatusChance } from '../js/battle.js';
import { gearDef, makeGear } from '../js/character.js';
import { parseAmounts } from '../js/csv.js';
import { describeIntrinsicEffects } from '../js/equipment-effects.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { canCraft, craft, craftAccess, enchant, enchantFamilies } from '../js/workshop.js';
import { installWorldEnemyRedesign } from '../js/world-enemy-redesign.js';
import { MemoryStorage, readJson } from './helpers.js';

const data = installWorldEnemyRedesign(loadData({ worldLayout: 'map5' }), readJson('world_enemy_redesign.json'));
const accessories = [...data.armorEquipment.definitions.values()].filter(def => def.fixedResistanceOnly && def.star <= 2);
const fresh = () => createNewGame(data, defaultPartySpecs(data));

function makeFromRecipe(game, def, rng) {
  const entry = craftAccess(data, def, 2);
  const { recipe } = entry;
  game.facilities.workshop = entry.requiredLevel;
  game.gold = recipe.gold;
  game.storage.materials = Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
  assert.ok(canCraft(data, game, def));
  craft(data, game, def, rng);
  assert.equal(game.gold, 0);
  assert.deepEqual(game.storage.materials, {});
  return game.storage.gear.at(-1);
}

test('32対策を工房Lv1〜2で解放し、公開★1にある通年の通常素材で制作できる', () => {
  assert.equal(accessories.length, 32);
  assert.deepEqual([1, 2].map(star => accessories.filter(def => def.star === star).length), [8, 24]);
  const fixedEffects = accessories.flatMap(def => Object.keys(def.intrinsicEffects));
  assert.deepEqual(new Set(fixedEffects), new Set([
    ...[...data.elements.keys()].map(id => 'ELEM_RES:' + id),
    ...[...data.statusEffects.keys()].map(id => 'STATUS_RES:' + id),
  ]));
  const earlyMaterials = new Set(data.worldRoutes.nodes.filter(node => node.rank === 1).flatMap(node =>
    node.pool.map(id => data.monsters.get(id)).filter(monster => monster.season === 'all')
      .map(monster => monster.materialCommon)));
  for (const kind of ['ring', 'necklace', 'bracelet', 'charm']) {
    const effects = accessories.filter(def => def.kind === kind).flatMap(def => Object.keys(def.intrinsicEffects));
    assert.equal(effects.filter(id => id.startsWith('ELEM_RES:')).length, 3);
    assert.equal(effects.filter(id => id.startsWith('STATUS_RES:')).length, 5);
  }
  for (const def of accessories) {
    const access = craftAccess(data, data.equipment.get(def.id), def.star);
    assert.equal(access.requiredLevel, def.star);
    assert.equal(access.unlocked, true);
    assert.equal(craftAccess(data, def, def.star - 1).unlocked, false);
    assert.equal(access.recipe.gold, def.star === 1 ? 400 : 600);
    for (const { id } of parseAmounts(access.recipe.materials)) {
      const material = data.materials.get(id);
      assert.equal(material.kind, 'common', def.id);
      assert.ok(!material.season || material.season === 'all', def.id);
      assert.ok(earlyMaterials.has(id), def.id);
    }
    const gear = makeFromRecipe(fresh(), def, rngFor(31));
    assert.equal(gearDef(data, gear), def);
    assert.ok(describeIntrinsicEffects(data, def));
    assert.ok(Object.keys(gear.affixes).length >= 2);
    assert.ok(!Object.keys(gear.affixes).some(isResistanceAffix));
  }
});

test('固定耐性は戦闘で効き、生命素材で全再付与しても変わらない', () => {
  const game = fresh(), member = game.party[0];
  const def = accessories.find(row => Object.hasOwn(row.intrinsicEffects, 'STATUS_RES:bleed'));
  const gear = makeFromRecipe(game, def, rngFor(1));
  const battle = { round: 1, partyBuffs: {}, allies: game.party.map(() => ({ statuses: {}, buffs: {}, masterEffects: {} })) };
  assert.equal(allyStatusChance(data, game, battle, 0, 'bleed', .5, { statusResist: 0 }), .5);
  member.equip.accessory1 = gear;
  assert.equal(allyStatusChance(data, game, battle, 0, 'bleed', .5, { statusResist: 0 }), .425);
  const life = data.materials.get('essence_life_1');
  assert.equal(affixV2Material(data, def, life).weight, 4);
  assert.ok(enchantFamilies(data, def, life).includes('HEAL_RECEIVED'));
  assert.ok(!commonAffixV2Candidates(data, def).some(row => isResistanceAffix(row.id)));
  game.gold = 10000;
  game.storage.materials = { essence_life_1: 1, enchant_powder: 100 };
  enchant(data, game, gear, life.id, rngFor(2));
  assert.equal(game.storage.materials[life.id], undefined);
  assert.ok(Object.hasOwn(gear.affixes, 'HP') || Object.hasOwn(gear.affixes, 'HEAL_RECEIVED'));
  assert.ok(!Object.keys(gear.affixes).some(isResistanceAffix));
  assert.equal(allyStatusChance(data, game, battle, 0, 'bleed', .5, { statusResist: 0 }), .425);

  const attackWard = accessories.find(row => Object.hasOwn(row.intrinsicEffects, 'ELEM_RES:none'));
  member.equip.accessory1 = makeFromRecipe(game, attackWard, rngFor(4));
  assert.equal(allyElementMultiplier(data, game, battle, 0, 'none', true), .9);
  assert.equal(allyElementMultiplier(data, game, battle, 0, 'fire', true), 1);
  assert.ok(!commonAffixV2Candidates(data, data.equipment.get('charm_t4')).some(row => row.id === 'ELEM_RES:none'));
});

test('入れ替えた4レシピは旧品を引き継ぎ、新品とともに保存・再読込できる', () => {
  const game = fresh(), storage = new MemoryStorage();
  const replaced = [
    ['cr1_necklace', 'STATUS_RES:poison'],
    ['cr_field_satchel', 'STATUS_RES:silence'],
    ['cr2_charm', 'STATUS_RES:curse'],
    ['cr2_charm_summer', 'ELEM_RES:fire'],
  ];
  for (const [oldId, effect] of replaced) {
    assert.ok(data.equipment.has(oldId));
    const old = makeGear(game, oldId, { armorRulesGeneration: 1, effectSchema: 2, rarity: 'unique' });
    game.storage.gear.push(old);
    assert.equal(craftAccess(data, data.equipment.get(oldId), 2), null);
    const next = accessories.find(def => Object.hasOwn(def.intrinsicEffects, effect));
    assert.equal(next.name, gearDef(data, old).name);
    makeFromRecipe(game, next, rngFor(7));
  }
  new GameSession({ storage }).startNew(game);
  const saved = new GameSession({ storage }).game;
  assert.equal(saved.storage.gear.length, game.storage.gear.length);
  const legacyFire = saved.storage.gear.find(gear => gear.id === 'cr2_charm_summer');
  const newFire = saved.storage.gear.find(gear => gear.id === 'craft_resist_elem_res_fire');
  assert.deepEqual(gearDef(data, legacyFire).intrinsicEffects, { 'ELEM_RES:fire': 15, 'ELEM_RES:ice': -12 });
  assert.deepEqual(gearDef(data, newFire).intrinsicEffects, { 'ELEM_RES:fire': 12 });
});
