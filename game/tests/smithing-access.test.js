import test from 'node:test';
import assert from 'node:assert/strict';
import { craft, canCraft, craftAccess, facilityUnlocks, facilityUpgrade } from '../js/workshop.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { parseAmounts } from '../js/csv.js';
import { realGameData, seededRng } from './helpers.js';

const data = realGameData({ world: 'map2' });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('汎用武器は工房Lv1で制作でき、Lv11で★11・12の防具を同時に解放する', () => {
  const generic = [...data.equipment.values()].filter(def => {
    const access = craftAccess(data, def, 11);
    return access && !access.recipe;
  });
  assert.equal(generic.length, 756);
  assert.equal(generic.filter(def => def.slot !== 'shield').length, 720);
  const unlocks = facilityUnlocks(data, 'workshop', 11);
  for (const def of generic) {
    assert.ok(craftAccess(data, def, 11).unlocked, def.id);
    if (def.slot === 'weapon') {
      assert.deepEqual(craftAccess(data, def, 1), { recipe: undefined, requiredLevel: null, unlocked: true }, def.id);
      assert.ok(!unlocks.includes(def.name), def.id);
    } else if (def.star >= 11) {
      assert.equal(craftAccess(data, def, 10).unlocked, false, def.id);
      assert.equal(craftAccess(data, def, 11).requiredLevel, 11, def.id);
      assert.ok(unlocks.includes(def.name), def.id);
    } else assert.ok(!unlocks.includes(def.name), def.id);
  }
  const limited = facilityUnlocks(data, 'workshop', 2);
  assert.ok(limited.includes(data.equipment.get('heavy_head_t3').name));
  assert.ok(!limited.includes(data.equipment.get('sword_t3').name));
  assert.equal(craftAccess(data, [...data.equipment.values()].find(def => def.unique), 11), null);
});

test('ギルド上限を越えず、工房Lv11で所持素材1個と定価を払って★12防具を制作する', () => {
  const game = fresh();
  const def = data.equipment.get('heavy_head_t23');
  const price = Number(data.economy.get(12).craft_gold);
  const capEntry = data.facilityRanks.find(row => Number(row.rank) === 11);
  game.facilities.workshop = 10;
  game.rank = data.ranks.find(rank => rank.facilityCap === 10).id;
  game.storage.materials = { essence_life_4: 2, essence_life_3: 1 };
  game.gold = price + Number(capEntry.invest_cost);
  assert.throws(() => facilityUpgrade(data, game, 'workshop'), /上限/);
  assert.ok(!canCraft(data, game, def));
  const pre = structuredClone(game);
  assert.throws(() => craft(data, game, def), /工房ランク/);
  assert.deepEqual(game, pre);
  game.rank = 'S';
  facilityUpgrade(data, game, 'workshop');
  assert.equal(game.facilities.workshop, 11);
  assert.equal(game.gold, price);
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
  assert.deepEqual(craftAccess(data, def, 1), { recipe, requiredLevel: null, unlocked: true });
  assert.ok(!facilityUnlocks(data, 'workshop', level).includes(def.name));
  const withoutTopGenericTier = { ...data, facilityRanks: data.facilityRanks.map(row =>
    Number(row.rank) === level ? { ...row, craft_star_cap: def.star - 1 } : row) };
  assert.equal(craftAccess(withoutTopGenericTier, data.equipment.get(recipe.base_equipment_id), level), null);
  assert.ok(craftAccess(withoutTopGenericTier, def, level).unlocked);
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
