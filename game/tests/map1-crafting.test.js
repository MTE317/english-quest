import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { affixV2CommonBasis, affixV2CraftRating, affixV2Sample, rollAffixV2, rollCraftAffixSlots } from '../js/affix-rulebook-v2.js';
import { affixDisplayRating } from '../js/affix-display-rating.js';
import { bulkSellTargets } from '../js/bulk-gear-selling.js';
import { gearRarity } from '../js/equipment-scaling.js';
import { storageEntries } from '../js/storage-list.js';
import { sellPrice } from '../js/town.js';
import { makeEnemy, stealableIds } from '../js/battle.js';
import { gearDef, gearEffects, makeGear, maxHp, maxMp, weaponPower } from '../js/character.js';
import { parseAmounts, parseCsv } from '../js/csv.js';
import { afterBattle, startNextBattle, startRun } from '../js/dungeon.js';
import { resolveExploration } from '../js/exploration.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { materialsForEnemy, rollBattleLoot } from '../js/loot.js';
import { knownMap1MaterialSources } from '../js/map1-crafting.js';
import { monsterLootSummary, snapshotRewardProfile } from '../js/monster-rewards.js';
import { GameSession } from '../js/save.js';
import { bulkDismantleTargets, bulkDismantleYield, canCraft, craft, craftAccess, dismantle, dismantleMany, enchant, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { MemoryStorage, readCsv, readV3AdventureJson as readJson, seededRng } from './helpers.js';

import { conversionPreview, convertMaterials, essenceConversionTarget, genericCraftNeed } from '../js/essences.js';
import { knownCraftMaterialSources } from '../verification/legacy-adventure-v3/craft-material-sources.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, name]) => [
  key, name.endsWith('.json') ? readJson(name) : readCsv(name).rows,
]));
const config = readJson('map1_crafting.json');
// 武器再設計前のレシピを使い、MAP1と後続地域の制作経路を検証する。
const data = buildGameData({ ...raw, weaponCrafting: null, map1Crafting: config, worldEnemyRedesign: readJson('world_enemy_redesign.json') });
const newGame = () => createNewGame(data, defaultPartySpecs(data));
const newRules = { map1CraftingVersion: 1 };
const grassland = 'map1_grassland';
const castle = 'map1_castle';
const count = (items, id) => items.find(row => row.id === id)?.count ?? 0;
const craftRng = (slotRoll, values = () => 0) => () => {
  const result = slotRoll;
  slotRoll = undefined;
  return result ?? values();
};

function designCsv(name) {
  const path = new URL('../../docs/design/map1-crafting-economy/' + name, import.meta.url);
  return parseCsv(readFileSync(path, 'utf8')).rows;
}

test('全敵・295レシピ・4件の地域横断レシピを#396から取り込む', () => {
  assert.equal(data.map1Crafting.sites.size, 9);
  assert.equal(data.map1Crafting.drops.size, 58);
  for (const row of designCsv('drops.csv')) {
    const materials = data.map1Crafting.drops.get(row.enemy_id);
    assert.deepEqual(materials[0], { id: row.essence_id, count: 1, chance: Number(row.essence_pct) / 100 });
    if (row.rare_id) {
      assert.deepEqual(materials[1], { id: row.rare_id, count: Number(row.rare_count), chance: Number(row.rare_pct) / 100 });
    } else assert.equal(materials.length, 1);
  }
  assert.equal(data.map1Crafting.recipes.size, 295);
  for (const row of designCsv('recipes.csv')) {
    const recipe = data.map1Crafting.recipes.get(row.equipment_id);
    assert.equal(recipe.materials, row.materials, row.equipment_id);
    assert.equal(recipe.gold, Number(row.gold), row.equipment_id);
    assert.equal(recipe.gate, row.unlock, row.equipment_id);
    assert.equal(recipe.series, row.series, row.equipment_id);
  }
  const lateId = 'resist_s5_elem_res_dark';
  const late = data.equipment.get(lateId);
  const contract = data.armorEquipment.recipes.get(lateId);
  assert.equal(craftAccess(data, late).recipe.gold, contract.gold);
  assert.equal(craftAccess(data, late).recipe.materials, 'map2_reservoir_aquaguard_mat:7|essence_machine_2:2');
  assert.equal(data.map1Crafting.regionalMaterials.size, 4);
});

test('エッセンス・固有レアを別抽選し、固定素材と完成装備を落とさない', () => {
  const slime = makeEnemy(data, 'slime', { dungeonId: grassland });
  const sequence = (...rolls) => () => rolls.shift() ?? 0.99;
  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.69, .24), 0, newRules),
    [{ id: 'essence_life_1', count: 1 }]);
  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.70, .23), 0, newRules),
    [{ id: 'slime_rare', count: 1 }]);

  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.75, .24), .5, newRules),
    [{ id: 'essence_life_1', count: 1 }]);
  assert.deepEqual(materialsForEnemy(data, grassland, { ...slime, eliteId: 'elite' }, sequence(.99, .24), .5, newRules),
    [{ id: 'essence_life_1', count: 1 }]);
  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.99, .24), 0, newRules), []);

  const king = makeEnemy(data, 'map1_castle_lord', { dungeonId: castle, boss: true });
  const reward = (rng) => rollBattleLoot(data, newGame(), castle, 9, [king], rng, { ruleSnapshot: newRules });
  assert.deepEqual(reward(() => .99).materials, []);
  const wins = reward(() => 0);
  assert.equal(count(wins.materials, 'map1_thorn_crown_shard'), 2);
  assert.equal(count(wins.materials, 'essence_soul_2'), 1);
  assert.deepEqual(wins.gear, []);

  const bounty = { ...makeEnemy(data, 'map1_bounty_almiraj', { dungeonId: grassland }),
    bounty: true, bountyUniqueMaterial: 'map1_almiraj_horn' };
  const dryBounty = rollBattleLoot(data, newGame(), grassland, 1, [bounty], () => .99, { ruleSnapshot: newRules });
  const wonBounty = rollBattleLoot(data, newGame(), grassland, 1, [bounty], () => 0, { ruleSnapshot: newRules });
  assert.deepEqual(dryBounty.materials, []);
  assert.equal(count(wonBounty.materials, 'map1_almiraj_horn'), 1);
  assert.equal(count(wonBounty.materials, 'enchant_powder'), 2);
  assert.equal(count(wonBounty.materials, 'enhancement_stone_1'), 1);
  assert.deepEqual(wonBounty.gear, []);
});

test('同一の敵でもMAP2側と開始済みMAP1遠征では旧報酬が残る', () => {
  const sharedId = 'eq3_road_wisp';
  const other = data.worldRoutes.nodes.find(n => !data.map1Crafting.sites.has(n.id)
    && n.sections?.some(section => section.pool.includes(sharedId)));
  assert.ok(other);
  const enemy = makeEnemy(data, sharedId, { dungeonId: other.id });
  const game = newGame();
  const loot = rollBattleLoot(data, game, other.id, 1, [enemy], () => .2, { ruleSnapshot: newRules });
  assert.ok(loot.gear.length > 0);
  assert.ok(loot.materials.some(row => row.id === data.monsters.get(sharedId).materialCommon));
  const legacy = rollBattleLoot(data, game, 'map1_highway', 1, [enemy], () => .2, { ruleSnapshot: {} });
  assert.ok(legacy.gear.length > 0);
  assert.ok(legacy.materials.some(row => row.id === data.monsters.get(sharedId).materialCommon));
  const current = monsterLootSummary(data, data.monsters.get(sharedId), 'map1_highway');
  assert.equal(current.materials[0].id, 'essence_soul_1');
  assert.equal(monsterLootSummary(data, data.monsters.get(sharedId), other.id).materials[0].id, 'essence_soul_1');
});

test('新しい遠征を再開して決着し、直接報酬をバッグへ加える', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  startRun(data, session, { dungeonId: grassland, stoneId: '00', seed: 48312 });
  assert.equal(session.run.map1CraftingVersion, config.version);
  const battle = startNextBattle(data, session);
  assert.ok(battle);
  assert.ok(battle.enemies.every(enemy => data.essenceDefs.has(stealableIds(data, enemy)[0])));
  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  assert.equal(resumed.run.map1CraftingVersion, config.version);
  resumed.run.battle.result = 'win';
  for (const enemy of resumed.run.battle.enemies) enemy.hp = 0;
  const result = afterBattle(data, resumed);
  assert.deepEqual(result.loot.gear, []);
  assert.ok(result.loot.materials.some(row => data.essenceDefs.has(row.id)));
  assert.ok(Object.keys(resumed.run.backpack.materials).some(id => data.essenceDefs.has(id)));
});

test('探索の完成品枠はMAP1の新規遠征でゴールドになる', () => {
  const base = data.balance.dungeon.exploration;
  const dungeon = { ...data.balance.dungeon, exploration: { ...base, chest: { ...base.chest, weights: { gear: 1 } } } };
  const configured = { ...data, balance: { ...data.balance, dungeon } };
  function chest(rule) {
    const expedition = { dungeonId: grassland, ...rule, explorationPlan: [{ type: 'chest', floor: 1, id: 'test' }] };
    let result;
    resolveExploration(configured, newGame(), expedition, 1, 'spring', () => () => 0,
      (master, game, run, loot) => { result = loot; });
    return result;
  }
  assert.equal(chest({}).gear.length, 1);
  assert.deepEqual(chest(newRules).gear, []);
  assert.ok(chest(newRules).gold > 0);
});

test('工房Lv1で踏破前から武器を制作でき、賞金首の装飾品も討伐前に素材だけで作れる', () => {
  const game = newGame();
  const iron = data.equipment.get('sword_t2');
  const steel = data.equipment.get('sword_t4');
  const charm = data.equipment.get('u_almiraj_pin');
  const before = game.gold;
  craft(data, game, iron, seededRng(7));
  assert.equal(game.gold, before - 400);
  assert.equal(game.storage.gear.at(-1).rarity, 'common');
  assert.deepEqual(game.storage.gear.at(-1).craftPaidMaterials, {});
  game.storage.materials.essence_humanoid_demon_1 = 2;
  assert.equal(canCraft(data, game, steel), true);
  craft(data, game, steel, seededRng(7));
  assert.equal(game.storage.materials.essence_humanoid_demon_1, undefined);
  assert.equal(game.storage.gear.at(-1).rarity, 'common');

  game.storage.materials = { essence_ice_1: 2, map1_almiraj_horn: 1 };
  game.gold = 0;
  assert.equal(canCraft(data, game, charm), true);
  craft(data, game, charm, seededRng(7));
  assert.equal(game.gold, 0);
  const finishedCharm = game.storage.gear.at(-1);
  assert.notEqual(gearRarity(finishedCharm, gearDef(data, finishedCharm)), 'unique');
  assert.ok(gearDef(data, finishedCharm).intrinsicEffects['ELEM_RES:pierce'] > 0);
});

test('MAP1の全295件を初期セーブで制作し、複数素材の消費と装備生成を確認する', () => {
  const game = newGame();
  const stars = new Set();
  for (const recipe of data.map1Crafting.recipes.values()) {
    const def = data.equipment.get(recipe.id);
    const stock = Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
    game.gold = recipe.gold;
    game.storage.materials = { ...stock };
    assert.equal(canCraft(data, game, def), true, recipe.id);
    craft(data, game, def, seededRng(19));
    const gear = game.storage.gear.at(-1);
    assert.equal(gear.id, recipe.id);
    assert.deepEqual(gear.craftPaidMaterials, stock);
    const keys = Object.keys(gear.affixes);
    assert.equal(keys.length, 2, recipe.id);
    assert.equal(new Set(keys.map(id => data.affixV2.registry.get(id).family)).size, keys.length, recipe.id);
    assert.equal(gearRarity(gear, gearDef(data, gear)), gear.craftRating.rarity, recipe.id);
    assert.deepEqual(game.storage.materials, {});
    assert.equal(game.gold, 0);
    stars.add(def.star);
  }
  assert.deepEqual([...stars], [1, 2, 3, 4, 5]);
});

test('MAP2〜5の公開154レシピは全部位で工房Lv1から制作でき、異なる系統を抽選する', () => {
  const game = newGame();
  const previous = { ...data, map1Crafting: { ...data.map1Crafting, affixQuality: undefined } };
  const stars = new Map();
  const slots = new Set();
  for (const def of data.equipment.values()) {
    if (data.map1Crafting.recipes.has(def.id)) continue;
    const access = craftAccess(data, def);
    if (!access?.recipe || access.recipe.regionalCrafting) continue;
    const { recipe } = access;
    const before = craftAccess(previous, def);
    const { affixQuality, fixedEffects, ...unchanged } = recipe;
    assert.deepEqual({ ...access, recipe: { ...unchanged, affixQuality: undefined } }, { ...before, recipe: { ...before.recipe, affixQuality: undefined } }, def.id);
    assert.equal(recipe.affixQuality.slots, 6, def.id);

    const stock = Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
    game.gold = Number(recipe.gold);
    game.storage.materials = { ...stock };
    craft(data, game, def, seededRng(19));
    const gear = game.storage.gear.pop();
    const definition = gearDef(data, gear);
    const keys = Object.keys(gear.affixes);
    assert.equal(keys.length, 2, def.id);
    assert.equal(new Set(keys.map(id => data.affixV2.registry.get(id).family)).size, keys.length, def.id);
    assert.equal(gearRarity(gear, definition), gear.craftRating.rarity, def.id);
    assert.deepEqual(gear.craftRating,
      affixV2CraftRating(data, definition, gear.affixes, gear.affixContext.workshopMultiplier), def.id);
    for (const id of Object.keys(definition.intrinsicEffects ?? {})) assert.equal(gear.affixes[id], undefined, def.id);
    if (definition.addedElement) assert.equal(gear.affixes['ELEMENT:' + definition.addedElement], undefined, def.id);
    assert.deepEqual(gear.craftPaidMaterials, recipe.map1Crafting ? stock : undefined, def.id);
    assert.deepEqual(game.storage.materials, {}, def.id);
    assert.equal(game.gold, 0, def.id);
    slots.add(def.slot);
    stars.set(def.star, (stars.get(def.star) ?? 0) + 1);
  }
  assert.equal([...stars.values()].reduce((total, count) => total + count, 0), 154);
  assert.deepEqual([...stars.keys()].sort((a, b) => a - b), [2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...slots].sort(), ['accessory', 'arm', 'body', 'cloak', 'head', 'shield', 'weapon']);
});

test('MAP2〜5の強敵装備45種は討伐素材から製作でき、旧個体とは固定効果を区別する', () => {
  const regional = data.regionalCrafting;
  assert.equal(regional.recipes.size, 45);
  const rules = { regionalCraftingVersion: regional.version };
  for (const [id, recipe] of regional.recipes) {
    const game = newGame();
    const def = data.equipment.get(id);
    const monster = data.monsters.get(recipe.enemy);
    const profile = snapshotRewardProfile(data, monster.id);
    const [dungeonId] = regional.sources.get(monster.id);
    const enemy = { ...makeEnemy(data, monster.id, { dungeonId }), bounty: profile.role === 'bounty' };
    const materials = rollBattleLoot(data, game, dungeonId, 1, [enemy], () => .999, { ruleSnapshot: rules });
    assert.deepEqual(materials.gear, [], id);
    assert.deepEqual(monsterLootSummary(data, monster, dungeonId).unique, [], id);
    const [{ id: material, count: needed }] = parseAmounts(recipe.materials);
    assert.ok(count(materials.materials, material) >= needed, id);
    assert.ok(monsterLootSummary(data, monster, dungeonId).materials.some(row => row.id === material), id);
    game.storage.materials = { [material]: count(materials.materials, material) };
    game.gold = recipe.gold;
    assert.equal(canCraft(data, game, def), true, id);
    craft(data, game, def, seededRng(100));
    const gear = game.storage.gear.at(-1);
    assert.equal(gear.id, id);
    assert.equal(Object.keys(gear.affixes).length, 3, id);
    assert.ok(gear.craftRating, id);
    assert.deepEqual(gear.craftPaidMaterials, { [material]: needed }, id);
    for (const [effect, value] of Object.entries(recipe.fixedEffects ?? {})) {
      assert.equal(gearDef(data, gear).intrinsicEffects[effect], value, id);
      assert.equal(gear.affixes[effect], undefined, id);
      assert.equal(gearDef(data, makeGear(game, id, { effectSchema: 2 })).intrinsicEffects[effect], undefined, id);
    }
  }
});

test('新規遠征はMAP2でも通常装備を落とさず、旧遠征は従来の結果で再開する', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  const dungeonId = 'map2_white_quarry';
  session.game.worldJourney.visited.push(data.worldRoutes.nodes.find(node => node.id === dungeonId).key);
  session.game.worldJourney.stones.push('map_stone_2');
  startRun(data, session, { dungeonId, worldStoneId: 'map_stone_2', stoneId: '00', seed: 1980 });
  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  assert.equal(resumed.run.regionalCraftingVersion, data.regionalCrafting.version);
  assert.equal(resumed.run.regionalEssenceVersion, data.regionalCrafting.essenceVersion);
  const battle = startNextBattle(data, resumed);
  assert.ok(battle.enemies.every(enemy => !enemy.boss && !enemy.bounty));
  for (const enemy of resumed.run.battle.enemies) enemy.hp = 0;
  resumed.run.battle.result = 'win';
  const result = afterBattle(data, resumed);
  assert.deepEqual(result.loot.gear, []);
  assert.ok(result.loot.gold > 0);
  const oldRun = { ...resumed.run, regionalCraftingVersion: undefined };
  const old = rollBattleLoot(data, resumed.game, dungeonId, 1, battle.enemies, () => .2, { ruleSnapshot: oldRun });
  assert.ok(old.gear.length > 0);
});

test('★6〜7の標準装備78種を工房Lv1で種類不問のエッセンスから制作できる', () => {
  const game = newGame();
  assert.equal(data.regionalCrafting.genericRecipes.size, 78);
  for (const [id, recipe] of data.regionalCrafting.genericRecipes) {
    const def = data.equipment.get(id);
    const need = genericCraftNeed(data, def.star);
    const essence = [...data.essenceDefs.values()].filter(row => row.essenceStage === need.exactStage)[def.slot === 'weapon' ? 0 : 1];
    game.gold = recipe.gold;
    game.storage.materials = { [essence.id]: need.count };
    assert.equal(canCraft(data, game, def), true, id);
    craft(data, game, def, seededRng(13));
    const gear = game.storage.gear.pop();
    assert.equal(gear.id, id);
    assert.ok(gear.craftRating && Object.keys(gear.affixes).length === 2, id);
    const rng = seededRng(13);
    const craftSlots = rollCraftAffixSlots(recipe.affixQuality, rng);
    assert.deepEqual(gear.affixes, rollAffixV2(data, gearDef(data, gear), 'common', rng, { craftSlots, material: essence }).affixes, id);
    assert.deepEqual(game.storage.materials, {}, id);
  }
});

test('MAP2〜5の製作装備は再抽選後の評価と固定効果を保存し、旧個体は取得時の抽選方式を使う', () => {
  const previous = { ...data, map1Crafting: { ...data.map1Crafting, affixQuality: undefined } };
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  const def = data.equipment.get('resist_s5_elem_res_dark');
  session.transactTown(game => {
    game.facilities.workshop = 11;
    game.gold = 100_000;
    game.storage.materials = { map2_reservoir_aquaguard_mat: 14, essence_machine_2: 4, enchant_powder: 30 };
    craft(previous, game, def, seededRng(19));
    craft(data, game, def, craftRng(.27));
  });
  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  normalizeGame(data, resumed.game, resumed.run);
  resumed.transactTown(game => {
    const [legacy, gear] = game.storage.gear;
    const fixed = structuredClone(gearDef(data, gear).intrinsicEffects);
    assert.ok(fixed['ELEM_RES:dark'] > 0);
    assert.equal(gearRarity(legacy, gearDef(data, legacy)), 'unique');
    assert.equal(gearRarity(gear, gearDef(data, gear)), 'common');
    enchant(data, game, legacy, null, () => .9);
    assert.equal(legacy.craftRating, undefined);
    assert.ok(Object.values(legacy.affixOrigins).includes('unique'));
    enchant(data, game, gear, null, () => .48);
    assert.equal(Object.keys(gear.affixes).length, 3);
    assert.equal(gearRarity(gear), 'uncommon');
    const target = Object.keys(gear.affixes).find(id => {
      const effect = data.affixV2.registry.get(id);
      return effect.numeric && effect.max > effect.min;
    });
    assert.ok(target);
    const oldValue = gear.affixes[target];
    reroll(data, game, gear, target, () => .999999);
    assert.ok(gear.affixes[target] > oldValue);
    assert.deepEqual(gear.craftRating, affixV2CraftRating(data, gearDef(data, gear), gear.affixes,
      gear.affixContext.workshopMultiplier, gear.affixValueContext));
    assert.deepEqual(gearDef(data, gear).intrinsicEffects, fixed);
    assert.deepEqual(bulkDismantleYield(data, [gear]).craftRefund,
      { map2_reservoir_aquaguard_mat: 3, essence_machine_2: 1 });
  });
  const saved = new GameSession({ storage });
  assert.equal(saved.load(), 'ok');
  assert.deepEqual(saved.game.storage.gear, resumed.game.storage.gear);
});

test('単品と一括の分解で支払った材料を個体ごとに半分切り捨て、旧個体の払い戻しは加算しない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  const sword = data.equipment.get('u_oathblade');
  session.transactTown(game => {
    game.gold = 30_000;
    game.cleared = { [castle]: 1 };
    game.storage.materials = { essence_dark_2: 9, map1_oathblade_shard: 3, map1_thorn_crown_shard: 6 };
    for (let i = 0; i < 3; i++) craft(data, game, sword, seededRng(71 + i));
    game.storage.gear.push(makeGear(game, sword.id, { rarity: 'unique', effectSchema: 2 }));
  });
  const resumed = new GameSession({ storage });
  assert.equal(resumed.load(), 'ok');
  normalizeGame(data, resumed.game, resumed.run);
  resumed.transactTown(game => {
    const [first, second, third, old] = game.storage.gear.filter(gear => gear.id === sword.id);
    assert.equal(old.craftPaidMaterials, undefined);
    const member = game.party[0];
    assert.equal(gearDef(data, first).weaponBase, 315);
    assert.equal(gearDef(data, old).weaponBase, undefined);
    assert.ok(Math.abs(weaponPower(data, member, first) / weaponPower(data, member, old) - 315 * 1.1 / 175) < 1e-9);
    const gold = game.gold;
    dismantle(data, game, first);
    assert.equal(game.storage.materials.essence_dark_2, 1);
    assert.equal(game.storage.materials.map1_thorn_crown_shard, 1);
    assert.equal(game.storage.materials.map1_oathblade_shard, undefined);
    const filter = { stars: [5], rarities: [gearRarity(second), gearRarity(third), 'unique'] };
    const targets = bulkDismantleTargets(data, game, filter);
    assert.deepEqual(targets, [second, third, old]);
    const expected = { ...bulkDismantleYield(data, targets), uids: targets.map(gear => gear.uid) };
    assert.deepEqual(expected.craftRefund, { essence_dark_2: 2, map1_thorn_crown_shard: 2 });
    assert.throws(() => dismantleMany(data, game, filter, { ...expected, craftRefund: {} }), /変わりました/);
    const message = dismantleMany(data, game, filter, expected);
    assert.match(message, /呪冠の欠片2個/);
    assert.equal(game.storage.materials.essence_dark_2, 3);
    assert.equal(game.storage.materials.map1_thorn_crown_shard, 3);
    assert.equal(game.storage.materials.map1_oathblade_shard, undefined);
    assert.equal(game.gold, gold);
  });
});

test('工房の素材入手先は訪問済み地点で遭遇済みの敵に絞る', () => {
  const game = newGame();
  game.worldJourney.visited = ['08'];
  assert.deepEqual(knownMap1MaterialSources(data, game, 'map1_nightfire_core'), []);
  game.catalog = { monsters: ['eq3_road_wisp'] };
  assert.deepEqual(knownMap1MaterialSources(data, game, 'map1_nightfire_core'),
    [{ name: '古い街道', enemies: ['ヨルビ'] }]);
});

test('初期装備は0枠のコモン、製作品は数値の引きから7段階を判定する', () => {
  const game = newGame();
  for (const member of game.party) for (const gear of Object.values(member.equip).filter(Boolean)) {
    assert.deepEqual(gear.affixes, {});
    assert.equal(gearRarity(gear, gearDef(data, gear)), 'common');
  }
  const iron = data.equipment.get('sword_t2');
  const effects = ['STR', 'DEX', 'CRT', 'DEF_PIERCE', 'NORMAL_DMG', 'FIRST_HIT'];
  const tiers = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin'];
  const rolls = [0, .45, .55, .61, .67, .73, .86];
  for (const [i, roll] of rolls.entries()) {
    const affixes = Object.fromEntries(effects.map(id => [
      id, affixV2Sample(affixV2CommonBasis(data, iron, data.affixV2.registry.get(id), 'common'), () => roll, 1),
    ]));
    assert.equal(affixV2CraftRating(data, iron, affixes, 1).rarity, tiers[i]);
  }
});

test('枠数の境界は5・12・27・57・82・95%で、実際の制作に0〜6枠を適用する', () => {
  const quality = data.map1Crafting.affixQuality;
  const starts = [0, .05, .12, .27, .57, .82, .95];
  const def = data.equipment.get('u_well_maul');
  const game = newGame();
  for (const [slots, start] of starts.entries()) {
    const end = starts[slots + 1] ?? 1;
    assert.equal(rollCraftAffixSlots(quality, () => start), slots);
    assert.equal(rollCraftAffixSlots(quality, () => end - .000001), slots);
    game.gold = 10_000;
    game.storage.materials = { goblin_boss_mat: 1, essence_humanoid_demon_1: 2, enchant_powder: 20 };
    craft(data, game, def, craftRng(start, () => .999999));
    const gear = game.storage.gear.at(-1);
    const keys = Object.keys(gear.affixes);
    assert.equal(keys.length, slots);
    assert.equal(new Set(keys.map(id => data.affixV2.registry.get(id).family)).size, slots);
    assert.equal(gearDef(data, gear).intrinsicEffects['TYPE_BONUS:amorphous'], 12);
    assert.ok(!keys.includes('TYPE_BONUS:amorphous'));
    if (slots === 0) {
      assert.deepEqual(gear.craftRating, { score: 0, rarity: 'common' });
      const before = structuredClone(game);
      assert.throws(() => enchant(data, game, gear, null, () => .99), /0枠/);
      assert.deepEqual(game, before);
    }
  }
});

test('1〜6枠の境界ちょうどで昇格し、少数枠のレアリティ上限と評価点を保持する', () => {
  const def = data.equipment.get('sword_t2');
  const effects = ['STR', 'DEX', 'CRT', 'DEF_PIERCE', 'NORMAL_DMG', 'FIRST_HIT'];
  const tiers = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin'];
  const boundariesByCount = [
    [], [7.80, 9.60], [8.32, 9.15, 10.28], [8.46, 9.15, 9.71, 10.33, 10.86, 11.49],
    [8.55, 9.13, 9.61, 10.10, 10.54, 11.14], [8.60, 9.11, 9.54, 9.96, 10.32, 10.83],
    [8.63, 9.10, 9.49, 9.84, 10.16, 10.60],
  ];
  const gearAt = (count, score) => {
    const affixes = Object.fromEntries(effects.slice(0, count).map(id => {
      const basis = affixV2CommonBasis(data, def, data.affixV2.registry.get(id), 'common');
      const value = (basis.min + (basis.max - basis.min) * (score - 6) / 6) * basis.scale * basis.rarity;
      return [id, value];
    }));
    return { affixes, craftRating: affixV2CraftRating(data, def, affixes, 1) };
  };
  for (const [count, boundaries] of boundariesByCount.entries()) {
    if (!count) continue;
    for (const [index, score] of boundaries.entries()) {
      assert.equal(gearAt(count, score - .01).craftRating.rarity, tiers[index], `${count}枠・${score}未満`);
      assert.deepEqual(gearAt(count, score).craftRating, { score, rarity: tiers[index + 1] });
    }
    assert.equal(gearAt(count, 12).craftRating.rarity, tiers[boundaries.length]);
    assert.equal(gearAt(count, 9).craftRating.score, 9);
  }
});

test('付与効果の表示色は数値ごとの抽選範囲とその枠の再抽選倍率で決まる', () => {
  const def = data.equipment.get('sword_t2');
  const key = 'STR';
  const basis = affixV2CommonBasis(data, def, data.affixV2.registry.get(key), 'common');
  assert.ok(basis.workshopScale);
  const valueAt = (position, mul) => (basis.min + (basis.max - basis.min) * position) * basis.scale * basis.rarity * mul;
  const gear = { effectSchema: 2, craftRating: { rarity: 'common' }, affixOrigins: { [key]: 'common' },
    affixContext: { workshopMultiplier: 1 }, affixes: {} };
  for (const [position, rarity] of [[0, 'common'], [.35, 'uncommon'], [.55, 'rare'], [.7, 'epic'],
    [.82, 'legendary'], [.92, 'artifact'], [.98, 'origin']]) {
    gear.affixes[key] = valueAt(position, 1);
    assert.equal(affixDisplayRating(data, def, gear, key), rarity);
  }
  gear.affixes[key] = valueAt(.2, 2);
  gear.affixValueContext = { [key]: { workshopMultiplier: 2 } };
  assert.equal(affixDisplayRating(data, def, gear, key), 'common');
  assert.equal(affixDisplayRating(data, def, { ...gear, craftRating: undefined }, key), undefined);
  assert.equal(affixDisplayRating(data, def, { ...gear, affixContext: undefined, affixValueContext: undefined }, key), undefined);
});

test('井守の戦鎚の固定特効は新規製作個体に付き、全再付与後も6枠と別に働く', () => {
  const id = 'u_well_maul';
  const game = newGame();
  game.catalog = { defeats: { map1_well_keeper: 1 } };
  game.storage.materials = { goblin_boss_mat: 1, essence_humanoid_demon_1: 2, enchant_powder: 40 };
  const definition = data.equipment.get(id);
  const legacy = makeGear(game, id, { rarity: 'unique', effectSchema: 2 });
  assert.equal(gearDef(data, legacy).intrinsicEffects['TYPE_BONUS:amorphous'], undefined);
  craft(data, game, definition, craftRng(.95));
  const gear = game.storage.gear.at(-1);
  assert.equal(gearRarity(gear), 'common');
  assert.equal(gearDef(data, gear).intrinsicEffects['TYPE_BONUS:amorphous'], 12);
  enchant(data, game, gear, null, () => .999999);
  assert.equal(gearRarity(gear), 'origin');
  assert.equal(gear.affixes['TYPE_BONUS:amorphous'], undefined);
  assert.equal(gearDef(data, gear).intrinsicEffects['TYPE_BONUS:amorphous'], 12);
  assert.equal(game.storage.materials.enchant_powder, 36);
});

test('施設補正なしで数値だけ再抽選すると、再抽選した1枠の引きだけで評価が変わる', () => {
  const game = newGame();
  game.storage.materials = { enchant_powder: 20 };
  craft(data, game, data.equipment.get('sword_t2'), craftRng(.95, () => .48));
  const gear = game.storage.gear.at(-1);
  const before = structuredClone(gear);
  assert.equal(gearRarity(gear), 'uncommon');
  const [target] = Object.keys(gear.affixes).filter(key => {
    const effect = data.affixV2.registry.get(key);
    return effect.numeric && effect.workshopScale && effect.max > effect.min;
  });
  assert.ok(target);
  game.facilities.workshop = 11;
  reroll(data, game, gear, target, () => .999999);
  assert.equal(gearRarity(gear), 'rare');
  assert.equal(gear.affixContext.workshopMultiplier, 1);
  assert.equal(Object.keys(gear.affixValueContext).length, 1);
  assert.equal(gear.affixValueContext[target].workshopMultiplier, 1);
  assert.ok(gear.affixes[target] > before.affixes[target]);
  for (const id of Object.keys(before.affixes)) if (id !== target) assert.equal(gear.affixes[id], before.affixes[id]);
  assert.equal(game.storage.materials.enchant_powder, 19);
});

test('評価ランクは所持品と一括処分の絞り込みに反映し、基礎値と精算単価を変えない', () => {
  const game = newGame();
  const iron = data.equipment.get('sword_t2');
  craft(data, game, iron, () => .999999);
  const gear = game.storage.gear.at(-1);
  assert.equal(storageEntries(data, game, 'gear').find(entry => entry.gear === gear).rarity, 'origin');
  assert.deepEqual(bulkSellTargets(data, game, { stars: [1], rarities: ['origin'] }), [gear]);
  assert.deepEqual(bulkDismantleTargets(data, game, { stars: [1], rarities: ['origin'] }), [gear]);
  const lowerRating = { ...gear, craftRating: { score: 6, rarity: 'common' } };
  assert.equal(weaponPower(data, game.party[0], gear), weaponPower(data, game.party[0], lowerRating));
  assert.equal(sellPrice(data, gear), sellPrice(data, lowerRating));
  assert.deepEqual(bulkDismantleYield(data, [gear]), bulkDismantleYield(data, [lowerRating]));
});

test('名前付きの固定効果はMAP1〜5の新規製作でだけ付き、保存・再付与で残る', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  const g = newGame();
  g.facilities.workshop = 11;
  g.gold = 1_000_000;
  for (const site of data.map1Crafting.sites.keys()) g.cleared[site] = 1;
  g.catalog = { gear: [], monsters: [], defeats: Object.fromEntries([...data.monsters.keys()].map(id => [id, 1])) };
  session.startNew(g);
  session.transactTown(game => {
    for (const [id, effects] of data.map1Crafting.namedCraftEffects) {
      const def = data.equipment.get(id);
      const { recipe } = craftAccess(data, def, 11, game);
      assert.deepEqual(recipe.fixedEffects, effects, id);
      const previous = makeGear(game, id, { rarity: 'unique', effectSchema: 2 });
      assert.equal(previous.craftFixedEffects, undefined, id);
      for (const key of Object.keys(effects)) assert.equal(gearDef(data, previous).intrinsicEffects?.[key], undefined, id);
      game.storage.materials = Object.fromEntries(parseAmounts(recipe.materials).map(({ id, count }) => [id, count]));
      game.storage.materials.enchant_powder = 15;
      craft(data, game, def, seededRng(19));
      const gear = game.storage.gear.at(-1);
      enchant(data, game, gear, null, seededRng(20));
      const numeric = Object.keys(gear.affixes).find(key => data.affixV2.registry.get(key).numeric);
      reroll(data, game, gear, numeric, () => .2);
      assert.equal(Object.keys(gear.affixes).length, 2, id);
      assert.deepEqual(gear.craftFixedEffects, effects, id);
    }
  });
  const restored = new GameSession({ storage });
  assert.equal(restored.load(), 'ok');
  for (const [id, effects] of data.map1Crafting.namedCraftEffects) {
    const gear = restored.game.storage.gear.find(item => item.id === id);
    assert.deepEqual(gear?.craftFixedEffects, effects, id);
    const def = gearDef(data, gear);
    assert.deepEqual(Object.fromEntries(Object.keys(effects).map(key => [key, gearEffects(gear, def, data)[key]])), effects, id);
    assert.deepEqual(storageEntries(data, restored.game, 'gear').find(entry => entry.gear.uid === gear.uid).def, def, id);
  }
});

test('装備中の武器の数値再抽選・全再付与は現在HP・MPを上限へ丸め、回復や蘇生はしない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(newGame());
  session.transactTown(g => {
    const def = data.equipment.get('sword_t1'), member = g.party[0];
    const keys = ['HP', 'MP', 'STR', 'DEX', 'MAG', 'SPD'];
    const affixes = Object.fromEntries(keys.map(key => [key, 99]));
    const gear = makeGear(g, def.id, {affixes, rarity: 'common', affixOrigins: Object.fromEntries(keys.map(key => [key, 'common'])),
      effectSchema: 2, affixGeneration: 2, affixContext: { source: 'craft', workshopMultiplier: .7 }});
    gear.craftRating = affixV2CraftRating(data, def, affixes, .7);
    member.equip.weapon = gear;
    g.storage.materials.enchant_powder = 30;
    g.gold = 10_000;
    member.hp = maxHp(data, member); member.mp = maxMp(data, member);
    const hp = member.hp, mp = member.mp;
    reroll(data, g, gear, 'HP', () => 0);
    assert.equal(member.hp, maxHp(data, member));
    assert.ok(member.hp < hp);
    assert.equal(member.mp, mp);
    enchant(data, g, gear, null, () => 0);
    assert.equal(member.mp, maxMp(data, member));
    assert.ok(member.mp < mp);
    assert.ok(member.hp <= maxHp(data, member));
    member.hp = 0; member.mp = 1;
    enchant(data, g, gear, null, () => .99);
    assert.equal(member.hp, 0);
    assert.equal(member.mp, 1);
  });
  const restored = new GameSession({ storage });
  assert.equal(restored.load(), 'ok');
  assert.equal(restored.game.party[0].hp, 0);
  assert.equal(restored.game.party[0].mp, 1);
});

test('一括変換では貫き除けの腕輪の通常素材を残し、余剰だけを使う', () => {
  const game = newGame();
  game.facilities.workshop = 11;
  game.gold = 100_000;
  const def = data.equipment.get('resist_s3_elem_res_pierce');
  game.storage.materials = { mud_slime_mat: 30, poison_spider_mat: 3 };
  assert.equal(canCraft(data, game, def), true);
  const before = conversionPreview(data, game).flatMap(row => row.sources).find(row => row.id === 'mud_slime_mat');
  assert.ok(before.reserved >= 5 && before.available >= 5);
  convertMaterials(data, game);
  assert.equal(canCraft(data, game, def), true);
  assert.ok(game.storage.materials.mud_slime_mat >= before.reserved);
  assert.ok(game.storage.materials.mud_slime_mat < 30);
});

test('後続地域の素材と変換元を、訪問済み地域・遭遇済みの敵に限って案内する', () => {
  const game = newGame();
  const id = 'map2_reservoir_aquaguard';
  const node = data.worldRoutes.nodes.find(node => node.bossId === id || node.pool.includes(id));
  const material = data.monsters.get(id).materialCommon;
  assert.ok(node && material);
  game.worldJourney.visited = [node.key];
  assert.deepEqual(knownCraftMaterialSources(data, game, material), []);
  game.catalog = { gear: [], monsters: [id, 'snow_hare'] };
  assert.deepEqual(knownCraftMaterialSources(data, game, material), [
    { name: node.name, enemies: [data.monsters.get(id).name], via: null },
  ]);
  const target = essenceConversionTarget(data, material);
  assert.ok(target);
  const routes = knownCraftMaterialSources(data, game, target);
  assert.ok(routes.some(row => row.name === node.name && row.via === data.materials.get(material).name));
  assert.ok(routes.every(row => !row.enemies.includes(data.monsters.get('snow_hare').name)));
});

test('季節差し替えの素材情報はその地点の訪問・対象との遭遇後だけ表示する', () => {
  const game = newGame();
  const node = data.map1Crafting.sites.get(grassland);
  const id = 'pollen_bug';
  const material = 'essence_wind_1';
  assert.ok(node.sections.every(section => section.formation.patterns.every(row => !row.enemies.includes(id))));
  assert.ok(node.sections.some(section => section.formation.patterns.some(row =>
    row.seasonal_variants.spring?.to === id && row.seasonal_variants.spring.chance > 0)));
  const enemy = makeEnemy(data, id, { dungeonId: node.id });
  assert.equal(count(materialsForEnemy(data, node.id, enemy, () => .69, 0, newRules), material), 1);
  assert.equal(count(materialsForEnemy(data, node.id, enemy, () => .71, 0, newRules), material), 0);
  game.worldJourney.visited = [node.key];
  assert.deepEqual(knownCraftMaterialSources(data, game, material), []);
  game.catalog = { monsters: [id] };
  assert.deepEqual(knownCraftMaterialSources(data, game, material), [
    { name: node.name, enemies: [data.monsters.get(id).name], via: null },
  ]);
  game.worldJourney.visited = [];
  assert.deepEqual(knownCraftMaterialSources(data, game, material), []);
});

test('賞金首の御供は出現重みがある編成だけを通常敵の素材入手先に含める', () => {
  const node = data.map1Crafting.sites.get(grassland);
  const game = newGame();
  game.worldJourney.visited = [node.key];
  game.catalog = { monsters: ['slime'] };
  const bounty = { ...node.bounties[0], escortCounts: { 0: 50, 1: 50, 2: 0 } };
  const key = size => [node.key, bounty.id, bounty.floors[0], 'spring', size].join('|');
  // 同一の地点で通常編成の入手先を外し、御供の候補だけで表示を判定する。
  const fixture = (weight, size) => ({
    ...data,
    worldRoutes: { ...data.worldRoutes, nodes: [{ ...node, sections: [{ pool: ['pollen_bug'] }], bounties: [bounty] }] },
    worldEnemyRedesign: { bountyEscorts: { [key(size)]: [[['slime'], weight]] } },
  });
  assert.deepEqual(knownCraftMaterialSources(fixture(1, 1), game, 'essence_life_1'), [
    { name: node.name, enemies: [data.monsters.get('slime').name], via: null },
  ]);
  assert.deepEqual(knownCraftMaterialSources(fixture(0, 1), game, 'essence_life_1'), []);
  assert.deepEqual(knownCraftMaterialSources(fixture(1, 2), game, 'essence_life_1'), []);
});


test('MAP2〜5の全出現個体に直接エッセンス枠があり、既存素材と旧遠征は維持する', () => {
  const regional = data.regionalCrafting;
  const oldRules = { regionalCraftingVersion: regional.version };
  const rules = { ...oldRules, regionalEssenceVersion: regional.essenceVersion };
  assert.equal(regional.sites.size, 36);
  const regions = new Set();
  for (const node of data.worldRoutes.nodes.filter(node => regional.sites.has(node.id))) {
    regions.add(node.region);
    const encounters = new Map();
    for (const section of node.sections) for (const id of section.pool) encounters.set(id, 'normal');
    for (const battle of Object.values(node.fixedBattles ?? {})) {
      for (const id of battle.enemies) encounters.set(id, id === battle.boss ? 'boss' : 'normal');
    }
    for (const bounty of node.bounties ?? []) encounters.set(bounty.id, 'bounty');
    for (const [id, role] of encounters) {
      const row = regional.essenceDrops.get(id);
      assert.ok(row && data.essenceDefs.has(row.id), id);
      assert.ok([.7, .8, .9].includes(row.chance), id);
      assert.equal(row.count, 1, id);
      const enemy = { monsterId: id, boss: role === 'boss', bounty: role === 'bounty',
        rewardProfile: snapshotRewardProfile(data, id) };
      const legacy = materialsForEnemy(data, node.id, enemy, () => 0, 0, oldRules);
      const modern = materialsForEnemy(data, node.id, enemy, () => 0, 0, rules);
      assert.equal(count(modern, row.id), 1, id);
      assert.equal(count(legacy, row.id), 0, id);
      assert.deepEqual(modern.filter(item => item.id !== row.id), legacy, id);
      assert.equal(count(materialsForEnemy(data, node.id, enemy, () => .999, 0, rules), row.id), 0, id);
      assert.equal(count(materialsForEnemy(data, node.id, enemy, () => .999, .5, rules), row.id), 1, id);
      const summary = monsterLootSummary(data, data.monsters.get(id), node.id);
      assert.ok(summary.materials.some(item => item.id === row.id && item.chance === row.chance), id);
      assert.deepEqual(summary.steal, role === 'bounty' ? [] : [row.id], id);
    }
  }
  assert.equal(regions.size, 4);
});

test('地域の直接エッセンスは素材入手先に変換不要として表示される', () => {
  const node = data.worldRoutes.nodes.find(node => node.id === 'map2_sluice_ruins');
  const id = node.sections[0].formation.patterns[0].enemies[0];
  const game = newGame();
  game.worldJourney.visited = [node.key];
  game.catalog = { gear: [], monsters: [id] };
  const row = data.regionalCrafting.essenceDrops.get(id);
  assert.ok(knownCraftMaterialSources(data, game, row.id)
    .some(source => source.name === node.name && source.via === null));
});
