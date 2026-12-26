import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { guildHabitatInfo } from '../js/guild-habitat.js';
import { dropRefreshNamed } from '../js/drop-refresh.js';
import { installDropRefreshMaterials } from '../js/drop-refresh-materials.js';
import { equipmentJobGrades } from '../js/ui/equipment-effect-display.js';
import { dropRefreshCollectionRows, dropRefreshMonsterDropText, dropRefreshMonsterInfo, dropRefreshSiteInfo } from '../js/ui/drop-refresh-catalog.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { readJson } from './helpers.js';

const raw = loadRaw();
raw.balance = { ...raw.balance, loot_refresh:{...raw.balance.loot_refresh,active:false} };
raw.materialCraftRecipes = readJson('material_craft_recipes_v2.json');
raw.recipeUnlocks = readJson('legacy/recipe_unlocks.json');
const data = buildGameData(raw);
// These view models use the same data as the integration build. Opt into the staging flag after build.
data.balance.loot_refresh = { ...data.balance.loot_refresh, active:true };
if (!data.materials.has('mana_star_1')) installDropRefreshMaterials(data);
const fresh = () => createNewGame(data,defaultPartySpecs(data));

test('ギルドのレシピ情報を取り除き、ダンジョンの装備★・抽選内訳を示す', () => {
  const game=fresh(), id='map1_grassland';
  game.habitatPurchases=[id];
  assert.deepEqual(guildHabitatInfo(data,game,id,'spring').recipes,{unlocked:0,total:0});
  assert.ok(guildHabitatInfo(data,game,id,'spring').slots.every(slot => !slot.hasLockedRecipe && slot.encounteredId===null));
  const { star, categories }=dropRefreshSiteInfo(data,id);
  assert.equal(star,1);
  assert.deepEqual(categories.map(({label,rate})=>[label,Math.round(rate*100)]),[
    ['武器',40],['防具',30],['盾',5],['マント',10],['装飾品',15],
  ]);
});

test('図鑑は装備率、魔素、固有候補を実データ通りに出し、未訪問地点の★は出さない', () => {
  const game=fresh();
  game.worldJourney.seen.push('01');
  const slime = data.monsters.get('slime');
  const normal = dropRefreshMonsterInfo(data,game,slime);
  assert.deepEqual(normal.ordinary,[2,3,4]);
  assert.equal(normal.equipmentChance,.5); // ボス等の取り巻きだけ個別
  assert.deepEqual(normal.rewards.map(({star})=>star),[1]);
  assert.match(dropRefreshMonsterDropText(data,normal),/通常戦：共通装備2〜4点.*魔素 ★1（40%）.*共通装備/);
  const gram = data.monsters.get('map1_well_keeper');
  const boss = dropRefreshMonsterInfo(data,game,gram,'map1_well');
  assert.equal(boss.equipmentChance,1);
  assert.match(dropRefreshMonsterDropText(data,boss),/レア以上/);
  assert.equal(boss.rewards[0].materials[0].min,3);
  assert.deepEqual(boss.rewards[0].named.map(row=>row.id),dropRefreshNamed(data,gram.id,1).map(({def})=>def.id));
});

test('装備収集は同名を重複加算せず、★0を除く。武器はDも含めて全職を装備可能として表示する', () => {
  const game=fresh();
  const def = data.equipment.get('sword_t2');
  const grades = equipmentJobGrades(data,def);
  assert.equal(grades.flatMap(([,names])=>names).length,data.jobsById.size);
  assert.ok(grades.some(([grade])=>grade==='D'));
  game.catalog = {gear:['sword_t2','sword_t2','starter_sword']};
  assert.equal(dropRefreshCollectionRows(data,game)[0].collected,1);
  assert.ok(dropRefreshCollectionRows(data,game).every(row=>row.star>=1));
});
