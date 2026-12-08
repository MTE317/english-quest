import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEnemy, stealableIds } from '../js/battle.js';
import { gearDef, makeGear, weaponPower } from '../js/character.js';
import { parseAmounts, parseCsv } from '../js/csv.js';
import { afterBattle, startNextBattle, startRun } from '../js/dungeon.js';
import { resolveExploration } from '../js/exploration.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { materialsForEnemy, rollBattleLoot } from '../js/loot.js';
import { knownMap1MaterialSources } from '../js/map1-crafting.js';
import { monsterLootSummary } from '../js/monster-rewards.js';
import { GameSession } from '../js/save.js';
import { bulkDismantleTargets, bulkDismantleYield, canCraft, craft, craftAccess, dismantle, dismantleMany } from '../js/workshop.js';
import { MemoryStorage, readCsv, readJson, seededRng } from './helpers.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, name]) => [
  key, name.endsWith('.json') ? readJson(name) : readCsv(name).rows,
]));
const config = readJson('map1_crafting.json');
const data = buildGameData({ ...raw, map1Crafting: config, worldEnemyRedesign: readJson('world_enemy_redesign.json') });
const newGame = () => createNewGame(data, defaultPartySpecs(data));
const newRules = { map1CraftingVersion: 1 };
const grassland = 'map1_grassland';
const castle = 'map1_castle';
const count = (items, id) => items.find(row => row.id === id)?.count ?? 0;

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
  const level = Number(contract.workshop_rank);
  assert.equal(craftAccess(data, late, level - 1).unlocked, false);
  assert.equal(craftAccess(data, late, level).recipe.gold, contract.gold);
  assert.equal(craftAccess(data, late, level).recipe.materials, 'map2_reservoir_aquaguard_mat:7|essence_machine_2:2');
  assert.equal(data.map1Crafting.regionalMaterials.size, 4);
});

test('エッセンス・固有レアを別抽選し、固定素材と完成装備を落とさない', () => {
  const slime = makeEnemy(data, 'slime', { dungeonId: grassland });
  const sequence = (...rolls) => () => rolls.shift() ?? 0.99;
  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.69, .24), 4, newRules),
    [{ id: 'essence_life_1', count: 1 }]);
  assert.deepEqual(materialsForEnemy(data, grassland, slime, sequence(.70, .23), 4, newRules),
    [{ id: 'slime_rare', count: 1 }]);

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
  assert.notEqual(monsterLootSummary(data, data.monsters.get(sharedId), other.id).materials[0].id, 'essence_soul_1');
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

test('工房Lv1で基本品と踏破解禁品を制作し、討伐済みの賞金首の品はGなしで作れる', () => {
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
  game.cleared = { map1_grassland: 10, map1_well: 1 };
  assert.equal(canCraft(data, game, steel), false);
  assert.throws(() => craft(data, game, steel), /3か所/);
  game.cleared.map1_woods = 1;
  assert.equal(canCraft(data, game, steel), true);
  craft(data, game, steel, seededRng(7));
  assert.equal(game.storage.materials.essence_humanoid_demon_1, undefined);
  assert.equal(game.storage.gear.at(-1).rarity, 'common');

  game.storage.materials = { essence_ice_1: 2, map1_almiraj_horn: 1 };
  assert.equal(canCraft(data, game, charm), false);
  game.catalog.defeats = { map1_bounty_almiraj: 1 };
  game.gold = 0;
  craft(data, game, charm, seededRng(7));
  assert.equal(game.gold, 0);
  assert.equal(game.storage.gear.at(-1).rarity, 'unique');
  assert.ok(gearDef(data, game.storage.gear.at(-1)).intrinsicEffects['ELEM_RES:pierce'] > 0);
});

test('295件すべてを進行解禁・複数素材の消費・生成まで通せる', () => {
  const game = newGame();
  game.cleared = Object.fromEntries([...data.map1Crafting.sites.keys()].map(id => [id, 1]));
  game.catalog = { defeats: Object.fromEntries([...data.map1Crafting.drops.keys()].map(id => [id, 1])) };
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
    assert.deepEqual(game.storage.materials, {});
    assert.equal(game.gold, 0);
    stars.add(def.star);
  }
  assert.deepEqual([...stars], [1, 2, 3, 4, 5]);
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
    const filter = { stars: [5], rarities: ['unique'] };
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
