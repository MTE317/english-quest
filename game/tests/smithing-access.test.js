import test from 'node:test';
import assert from 'node:assert/strict';
import { craft, canCraft, craftAccess } from '../verification/legacy-adventure-v3/workshop.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { parseAmounts } from '../js/csv.js';
import { realGameData, seededRng } from './helpers.js';

const data = realGameData({ world: 'map2' });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('汎用装備756件は制作候補に入り、専用の制作経路がない固有品は除外する', () => {
  const generic = [...data.equipment.values()].filter(def => {
    const access = craftAccess(data, def);
    return access && !access.recipe;
  });
  assert.equal(generic.length, 756);
  assert.equal(generic.filter(def => def.slot !== 'shield').length, 720);
  assert.equal(generic.filter(def => def.star >= 11).length, 126);
  assert.equal(craftAccess(data, [...data.equipment.values()].find(def => def.unique)), null);
});

test('工房Lv1でも所持素材1個と定価を払って★12の汎用防具を制作できる', () => {
  const game = fresh();
  const def = data.equipment.get('heavy_head_t23');
  const price = Number(data.economy.get(12).craft_gold);
  game.storage.materials = { essence_life_4: 2, essence_life_3: 1 };
  game.gold = price;
  assert.equal(game.facilities.workshop, 1);
  assert.ok(canCraft(data, game, def));
  const supplied = structuredClone(game);
  game.gold--;
  const insufficientGold = structuredClone(game);
  assert.ok(!canCraft(data, game, def));
  assert.throws(() => craft(data, game, def), /お金/);
  assert.deepEqual(game, insufficientGold);
  game.gold = supplied.gold;
  delete game.storage.materials.essence_life_4;
  const insufficientMaterial = structuredClone(game);
  assert.ok(!canCraft(data, game, def));
  assert.throws(() => craft(data, game, def), /素材/);
  assert.deepEqual(game, insufficientMaterial);
  game.storage.materials = supplied.storage.materials;
  craft(data, game, def, seededRng(123));
  assert.equal(game.gold, 0);
  assert.deepEqual(game.storage.materials, { essence_life_4: 1, essence_life_3: 1 });
  assert.equal(game.storage.gear.at(-1).id, def.id);
});

test('専用武器は工房Lv条件を外し、素材・資金不足時には支払わない', () => {
  const game = fresh();
  const recipe = data.recipes.find(r => {
    const d = data.equipment.get(r.id);
    return d.slot === 'weapon' && Number(r.workshop_rank) !== d.star && parseAmounts(r.materials).length > 1;
  });
  assert.ok(recipe, '装備★と必要Lvが異なる実データ');
  const def = data.equipment.get(recipe.id), items = parseAmounts(recipe.materials);
  const level = Number(recipe.workshop_rank), price = Number(recipe.gold);
  const materials = Object.fromEntries(items.map(({id,count}) => [id,count]));
  assert.deepEqual(craftAccess(data, def), { recipe });
  const withoutTopGenericTier = { ...data, facilityRanks: data.facilityRanks.map(row =>
    Number(row.rank) === level ? { ...row, craft_star_cap: def.star - 1 } : row) };
  assert.equal(craftAccess(withoutTopGenericTier, data.equipment.get(recipe.base_equipment_id)), null);
  assert.ok(craftAccess(withoutTopGenericTier, def));
  game.storage.materials = { ...materials };
  game.gold = price;
  const unchanged = (error) => {
    const saved = structuredClone(game);
    assert.ok(!canCraft(data, game, def));
    assert.throws(() => craft(data, game, def, seededRng(45)), error);
    assert.deepEqual(game, saved);
  };
  game.gold--;
  unchanged(/お金/);
  game.gold++;
  delete game.storage.materials[items.at(-1).id];
  unchanged(/素材/);
  game.storage.materials = { ...materials };
  assert.ok(canCraft(data, game, def));
  craft(data, game, def, seededRng(45));
  assert.equal(game.gold, 0);
  assert.deepEqual(game.storage.materials, {});
  assert.equal(game.storage.gear.at(-1).id, def.id);
});
